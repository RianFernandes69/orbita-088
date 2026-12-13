"""Mission Control dc5463a. Offline except for explicit tls command."""
import argparse, collections, json, math, re, socket, ssl, struct, sys, time
from pathlib import Path
from urllib.parse import urlsplit

ROUTES = {
    "POST /api/v1/auth/login":"login", "GET /api/v1/auth/me":"sessao",
    "POST /api/v1/auth/refresh":"renovacao","GET /api/v1/admin/orders":"pedidos",
    "GET /api/v1/admin/orders/metrics":"relatorios",
    "GET /api/v1/admin/catalog/products":"produtos",
    "GET /api/v1/admin/orders/catalog":"catalogo_pedido",
    "GET /api/v1/health/ready":"prontidao",
}
INTERNAL = ("db_checkout_ms db_checkouts db_connect_ms db_connection_opens sql_count "
            "db_query_ms db_commit_ms db_rollback_ms response_build_ms auth_ms "
            "password_verify_ms rate_limit_ms").split()
def valid(x):
    return type(x) in (float,int) and 0 <= x < 1e10

def stats(values):
    v=sorted(x for x in values if valid(x))
    n=len(v)
    if not n: return {}
    return dict(n=n,p50=round(v[math.ceil(.50*n)-1],3),p95=round(v[math.ceil(.95*n)-1],3),
                max=round(v[-1],3),p95_exploratorio=n<20)

def read(path):
    if not path.is_file() or path.stat().st_size>128*1024**2: raise ValueError()
    return path.read_text(encoding="utf-8-sig")

def records(path):
    if not path: return []
    s=read(path).strip()
    items=json.loads(s) if s.startswith("[") else [json.loads(x) for x in s.splitlines() if x.strip()]
    for x in items:
        if isinstance(x.get("message"),str) and x["message"].lstrip().startswith("{"):
            x=json.loads(x["message"])
        yield x

def key(x):
    return x if isinstance(x,str) and re.fullmatch("[0-9a-f]{32}",x) else None

def region(x):
    return x if isinstance(x,str) and re.fullmatch("[a-z]{3}[0-9]",x) else None

def summary(rows):
    groups=collections.defaultdict(list)
    for row in rows:
        for phase in ("todas",row["fase"]):
            groups[row["rota"],phase,row["regiao"]].append(row)
    out=[]
    for (route,phase,reg),items in sorted(groups.items()):
        ok=[x for x in items if 200<=x["status"]<300 and not x["cache"]]
        fields=sorted({k for x in ok for k in x if valid(x[k]) and k not in ("status","seq")})
        out.append(dict(rota=route,fase=phase,regiao=reg,total=len(items),sucessos_sem_cache=len(ok),
                        metricas={k:stats(x.get(k) for x in ok) for k in fields}))
    return out

def analyze(host,entries,events,meta):
    if not re.fullmatch(r"[a-z0-9.-]+",host): raise ValueError()
    logs={}; starts={}; seen=set(); actual={}
    for e in events:
        i=key(e.get("instance_id"))
        if i and e.get("event") in ("application_imported","application_started","application_configured"):
            for k in ("import_ms","lifespan_ms","configure_ms"):
                if valid(e.get(k)): starts.setdefault(i,{})[k]=e[k]
        rid=key(e.get("request_id"))
        if e.get("event")=="request_completed" and rid:
            if rid in logs: raise ValueError()
            logs[rid]=e
    for m in meta:
        rid=key(m.get("request_id"))
        if not rid or rid in actual or not region(m.get("region")): raise ValueError()
        if m.get("cold") is not None and type(m["cold"]) is not bool: raise ValueError()
        if m.get("init_ms") is not None and not valid(m["init_ms"]): raise ValueError()
        actual[rid]=m
    rows=[]; counts=collections.Counter(); codes=collections.Counter()
    for seq,e in enumerate(entries,1):
        req=e["request"]; u=urlsplit(req["url"])
        if u.scheme!="https" or u.hostname!=host or u.port not in (None,443):
            counts["fora_origem"]+=1
            continue
        res=e["response"]; t=e.get("timings",{})
        h={x["name"].lower():x["value"] for x in res.get("headers",[])}
        rid=key(h.get("x-request-id")); cached=h.get("x-vercel-cache","").upper() in ("HIT","STALE") or bool(e.get("_fromCache") or res.get("_fromDiskCache") or res.get("_fromServiceWorker"))
        status=res["status"]
        if type(status)!=int or not 0<=status<=599: raise ValueError()
        codes[status]+=1
        route=ROUTES.get(req["method"]+" "+u.path.rstrip("/"),"outra_api" if u.path.startswith("/api/") else "pagina_recurso")
        counts[route]+=1
        if cached: counts["cache"]+=1
        if not 200<=status<300: counts["fora_2xx"]+=1
        if cached or not rid or rid in seen: rid=None
        if rid: seen.add(rid)
        log=logs.get(rid,{})
        if log and (log.get("status")!=status or log.get("method")!=req["method"]):
            raise ValueError()
        if log: counts["correlacionadas"]+=1
        a=actual.get(rid,{})
        phase={True:"fria",False:"quente"}.get(a.get("cold"),"desconhecida")
        first=log.get("first_api_request")
        if phase=="desconhecida" and type(first) is bool:
            phase="primeira_api" if first else "api_subsequente"
        chain=h.get("x-vercel-id","").split("::")[:-1]
        chain=[v for v in chain if region(v)]
        row=dict(seq=seq,rota=route,status=status,cache=cached,fase=phase,
                 regiao=a.get("region","incerta"),saltos_vercel=chain[:4])
        if type(first) is bool: row["primeira_api"]=first
        def put(k,v):
            if valid(v): row[k]=round(v,3)
        put("total_ms",e.get("time"))
        for k in ("blocked","dns","connect","ssl","send","wait","receive"):
            put(k+"_ms",t.get(k))
        if valid(t.get("wait")):
            put("ttfb_ms",sum(t[k] for k in ("blocked","dns","connect","send","wait") if valid(t.get(k))))
        if valid(t.get("connect")) and valid(t.get("ssl")):
            put("tcp_estimado_ms",t["connect"]-t["ssl"])
        put("bytes_transferidos",res.get("_transferSize"))
        put("servidor_ms",log.get("duration_ms"))
        put("init_ms",a.get("init_ms"))
        if first is True: row.update(starts.get(key(log.get("instance_id")),{}))
        for k in INTERNAL: put(k,log.get("timings",{}).get(k))
        if "total_ms" in row and "servidor_ms" in row:
            put("fora_app_estimado_ms",row["total_ms"]-row["servidor_ms"])
        rows.append(row)
    if not rows: raise ValueError()
    return dict(versao_alvo="dc5463a",origem_total=len(rows),contagens=dict(counts),
                status=dict(codes),logs_sem_par=len(logs.keys()-seen),metadados_sem_par=len(actual.keys()-seen),
                resumo=summary(rows),amostras=rows)

def server_only(events,meta):
    events=list(events)
    entries=[]
    for e in events:
        if e.get("event")!="request_completed" or not key(e.get("request_id")): continue
        route=e.get("route")
        if str(e.get("method"))+" "+str(route) not in ROUTES: continue
        entries.append({"request":{"method":e["method"],"url":"https://offline.invalid"+route},
                        "response":{"status":e["status"],"headers":[{"name":"X-Request-ID","value":e["request_id"]}]}})
    result=analyze("offline.invalid",entries,events,meta)
    result["modo"]="somente rotas selecionadas dos logs, sem rede do navegador"
    return result

def tls(host,ca):
    if not re.fullmatch(r"(?:aws-[0-9]+-sa-east-1\.pooler\.supabase\.com|db\.[a-z0-9]{20}\.supabase\.co)",host):
        raise ValueError()
    ctx=ssl.create_default_context(cafile=str(ca) if ca else None)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_2
    clock=time.perf_counter
    t0=clock()
    family,kind,proto,_,addr=socket.getaddrinfo(host,5432,type=socket.SOCK_STREAM)[0]
    t1=clock()
    with socket.socket(family,kind,proto) as sock:
        sock.settimeout(8); sock.connect(addr); t2=clock()
        sock.sendall(struct.pack("!II",8,80877103))
        if sock.recv(1)!=b"S": raise ValueError()
        t3=clock()
        with ctx.wrap_socket(sock,server_hostname=host) as verified:
            t4=clock(); version=verified.version()
    return dict(tls=version,**{k:round((b-a)*1000,3) for k,a,b in (
        ("dns_ms",t0,t1),("tcp_ms",t1,t2),("sslrequest_ms",t2,t3),
        ("handshake_ms",t3,t4),("ate_tls_ms",t0,t4))})

def main():
    p=argparse.ArgumentParser(allow_abbrev=False)
    sub=p.add_subparsers(dest="action",required=True)
    for action in ("offline","logs","tls"):
        q=sub.add_parser(action,allow_abbrev=False)
        q.add_argument("--saida",type=Path,required=True)
        if action!="tls":
            q.add_argument("--har",type=Path,required=action=="offline")
            q.add_argument("--host",required=action=="offline")
            q.add_argument("--logs",type=Path,required=action=="logs")
            q.add_argument("--funcoes",type=Path)
        else:
            q.add_argument("--ca",type=Path)
            q.add_argument("--autorizado",action="store_true",required=True)
    a=p.parse_args()
    if a.saida.exists(): raise ValueError()
    if a.action=="offline":
        report=analyze(a.host,json.loads(read(a.har))["log"]["entries"],records(a.logs),records(a.funcoes))
    elif a.action=="logs":
        report=server_only(records(a.logs),records(a.funcoes))
    else:
        report=tls(input("Somente hostname PostgreSQL autorizado, porta 5432: ").strip(),a.ca)
    with a.saida.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2,allow_nan=False)
    print("Relatório criado.")
if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("Falha segura:",type(exc).__name__,"Confira entradas, CA, acesso e nome de saída inédito.",file=sys.stderr)
        sys.exit(1)
