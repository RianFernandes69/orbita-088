import { api } from './api.js';

const form = document.getElementById('invitation-form');
const feedback = document.getElementById('invitation-feedback');
const submit = form.querySelector('button');
let token = new URLSearchParams(location.hash.slice(1)).get('token');
history.replaceState(null, '', location.pathname);

if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    token = null;
    feedback.textContent = 'Link de convite inválido. Solicite um novo link ao gerente.';
} else {
    submit.disabled = false;
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!token || submit.disabled) return;
    submit.disabled = true;
    feedback.textContent = 'Criando sua conta…';
    try {
        await api.post('/auth/employee-invitations/accept', {
            ...Object.fromEntries(new FormData(form)),
            token
        });
        token = null;
        form.reset();
        form.hidden = true;
        feedback.textContent = 'Conta criada! Entre no Mission Control com seu e-mail e senha.';
    } catch (error) {
        feedback.textContent = error.status === 409
            ? 'Convite indisponível ou e-mail diferente do informado. Confira os dados com o gerente.'
            : error.message || 'Não foi possível aceitar o convite.';
        submit.disabled = false;
    }
});
