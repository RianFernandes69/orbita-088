import json,unittest
from unittest.mock import patch,MagicMock
import mc

rid='a'*32
log=dict(event="request_completed",request_id=rid,method="GET",route="/api/v1/admin/orders",
         instance_id="b"*32,first_api_request=True,status=200,duration_ms=50,
         timings=dict(db_connect_ms=17,sql_count=3,secret="SEGREDO"))
entry=dict(request=dict(method="GET",url="https://painel.invalid/api/v1/admin/orders?x=SEGREDO",
                        postData=dict(text="SEGREDO")),
           response=dict(status=200,headers=[dict(name="X-Request-ID",value=rid),
           dict(name="X-Vercel-Id",value="iad1::gru1::SEGREDO"),dict(name="Set-Cookie",value="SEGREDO")]),
           timings=dict(dns=5,blocked=1,connect=30,ssl=20,send=2,wait=80,receive=10),time=128)
class Check(unittest.TestCase):
    def run_one(self,logs=(),meta=(),entries=None):
        return mc.analyze("painel.invalid",entries or [entry],logs,meta)
    def test_privacy(self):
        r=self.run_one([log])
        self.assertNotIn("SEGREDO",json.dumps(r))
        self.assertNotIn(rid,json.dumps(r))
        self.assertEqual(r["amostras"][0]["fase"],"primeira_api")
        self.assertEqual(r["amostras"][0]["regiao"],"incerta")
    def test_network(self):
        x=self.run_one()["amostras"][0]
        self.assertEqual((x["ttfb_ms"],x["tcp_estimado_ms"],x["fase"]),(118,10,"desconhecida"))
    def test_cold(self):
        x=self.run_one([log],[dict(request_id=rid,region="gru1",cold=True)])["amostras"][0]
        self.assertEqual((x["fase"],x["regiao"],x["db_connect_ms"]),("fria","gru1",17))
    def test_stats(self):
        self.assertEqual(mc.stats(range(1,101))["p95"],95)
        self.assertEqual(mc.stats([None,-1,0,10])["p50"],0)
    def test_errors(self):
        bad=dict(entry,response=dict(status=500))
        r=self.run_one(entries=[entry,bad,dict(entry,_fromCache=True)])
        self.assertEqual(r["resumo"][0]["sucessos_sem_cache"],1)
    def test_login(self):
        x=mc.server_only([dict(log,method="POST",route="/api/v1/auth/login",first_api_request=False)],[])
        self.assertEqual(x["amostras"][0]["rota"],"login")
        self.assertNotIn("ttfb_ms",x["amostras"][0])
    def test_conflict(self):
        with self.assertRaises(ValueError): self.run_one([log,log])
    def test_destinations(self):
        with patch("socket.getaddrinfo") as dns:
            for host in ("localhost","db.invalid","postgres://example","example.supabase.com"):
                with self.assertRaises(ValueError): mc.tls(host,None)
            dns.assert_not_called()
    def test_mock_tls(self):
        host="aws-0-sa-east-1.pooler.supabase.com"
        with patch("mc.socket.getaddrinfo",return_value=[(2,1,6,None,("192.0.2.1",5432))]),patch("mc.socket.socket") as make,patch("mc.ssl.create_default_context") as factory:
            sock=make.return_value.__enter__.return_value
            sock.recv.return_value=b"S"
            mc.tls(host,None)
            sock.sendall.assert_called_once_with(bytes.fromhex("0000000804d2162f"))
            factory.return_value.wrap_socket.assert_called_once_with(sock,server_hostname=host)
            sock.recv.return_value=b"N"
            with self.assertRaises(ValueError): mc.tls(host,None)
if __name__=="__main__": unittest.main()
