import { element } from './dashboard-ui.js';

const snapshots = new WeakMap();

function state(dialog) {
    return JSON.stringify(
        [...dialog.querySelectorAll('input, select, textarea')]
            .filter((field) =>
                dialog.id === 'library-picker'
                    ? field.type === 'file'
                    : !field.matches('input[type="search"], #order-item-picker select')
            )
            .map((field) => [field.name, field.type, field.value, field.checked])
    );
}

export function openDialog(dialog) {
    snapshots.set(dialog, state(dialog));
    dialog.showModal();
}

export function resetDialogBaseline(dialog) {
    if (dialog.open) snapshots.set(dialog, state(dialog));
}

export function requestDialogClose(dialog) {
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
}

for (const dialog of document.querySelectorAll('dialog.modal')) {
    const title = document.getElementById(dialog.getAttribute('aria-labelledby'));
    const existingHeader = title.closest('.modal-header, .panel-heading');
    const header = existingHeader ?? element('div');
    header.classList.add('modal-header');
    const button = header.querySelector('[data-modal-close]') ?? element('button', '×', 'button modal-x');
    button.type = 'button';
    button.setAttribute('aria-label', 'Fechar janela');
    if (!existingHeader) {
        title.before(header);
        header.append(title);
    }
    header.append(button);
    button.addEventListener('click', () => requestDialogClose(dialog));
    dialog.addEventListener('cancel', (event) => {
        // Os módulos podem bloquear o fechamento enquanto uma gravação está em andamento.
        if (dialog.querySelector('[data-modal-close]:disabled')) {
            event.preventDefault();
            return;
        }
        const initial = snapshots.get(dialog);
        if (initial !== undefined && state(dialog) !== initial && !window.confirm('Descartar alterações não salvas?')) {
            event.preventDefault();
        }
    });
    dialog.addEventListener('close', () => {
        if (!dialog.open) snapshots.delete(dialog);
    });
}
