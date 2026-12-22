import { byId, element, icon } from './dashboard-ui.js';

const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const dayLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
const keyOffset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

function isoDate(date) {
    const year = String(date.getFullYear()).padStart(4, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return [year, month, day].join('-');
}

export function setupReviewCalendar(form) {
    const dialog = byId('review-calendar');
    const days = byId('review-calendar-days');
    const previous = byId('review-calendar-prev');
    const next = byId('review-calendar-next');
    const clear = byId('review-calendar-clear');
    let field;
    let active;
    let today;

    function pick(value) {
        field.value = value;
        field.dispatchEvent(new Event('change', { bubbles: true }));
        dialog.close();
    }

    function render(focus = false) {
        const year = active.getFullYear();
        const month = active.getMonth();
        const first = new Date(active);
        first.setDate(1);
        const last = new Date(first);
        last.setMonth(month + 1, 0);
        byId('review-calendar-month').textContent = monthLabel.format(active);
        previous.disabled = year === 1 && month === 0;
        next.disabled = year === 9999 && month === 11;
        clear.hidden = !field.value;
        const cells = Array.from({ length: first.getDay() }, () => element('span'));
        let current;
        for (let day = 1; day <= last.getDate(); day += 1) {
            const date = new Date(first);
            date.setDate(day);
            const value = isoDate(date);
            const button = element('button', String(day), 'button');
            button.type = 'button';
            button.tabIndex = day === active.getDate() ? 0 : -1;
            button.setAttribute('aria-label', dayLabel.format(date));
            button.setAttribute('aria-pressed', String(value === field.value));
            if (value === isoDate(today)) button.setAttribute('aria-current', 'date');
            button.addEventListener('click', () => pick(value));
            if (button.tabIndex === 0) current = button;
            cells.push(button);
        }
        days.replaceChildren(...cells);
        if (focus) current?.focus();
    }

    function moveMonth(delta) {
        active.setDate(1);
        active.setMonth(active.getMonth() + delta);
        render();
    }

    previous.addEventListener('click', () => moveMonth(-1));
    next.addEventListener('click', () => moveMonth(1));
    byId('review-calendar-today').addEventListener('click', () => pick(isoDate(today)));
    clear.addEventListener('click', () => pick(''));
    days.addEventListener('keydown', (event) => {
        const offset = keyOffset[event.key];
        if (offset === undefined) return;
        event.preventDefault();
        const target = new Date(active);
        target.setDate(target.getDate() + offset);
        if (target.getFullYear() < 1 || target.getFullYear() > 9999) return;
        active = target;
        render(true);
    });

    for (const button of form.querySelectorAll('[data-review-date]')) {
        field = byId(button.dataset.reviewDate);
        button.replaceChildren(icon('calendar'));
        button.hidden = false;
        button.parentElement.classList.add('calendar-enhanced');
        button.addEventListener('click', () => {
            field = byId(button.dataset.reviewDate);
            today = new Date();
            const selected = new Date(field.value + 'T12:00:00');
            active = /^\d{4}-/.test(field.value) && !Number.isNaN(selected.getTime()) ? selected : new Date(today);
            byId('review-calendar-title').textContent = field.labels[0].textContent;
            render();
            dialog.showModal();
            days.querySelector('[tabindex="0"]').focus();
        });
    }
}
