// Agente de IA del portfolio: habla con el worker de Cloudflare, que es el que
// guarda la API key de Gemini. Acá solo se arma la conversación y se muestra.
(function () {
    var root = document.querySelector('[data-vg-chat]');
    if (!root) { return; }

    var endpoint = root.dataset.endpoint;
    var email = root.dataset.email;
    var toggle = root.querySelector('.vg-chat__toggle');
    var panel = root.querySelector('.vg-chat__panel');
    var log = root.querySelector('[data-vg-chat-log]');
    var form = root.querySelector('[data-vg-chat-form]');
    var input = form.querySelector('input');
    var send = form.querySelector('button');
    var suggestions = root.querySelector('[data-vg-chat-suggestions]');
    var greeting = log.innerHTML;

    var STORE = 'vg-chat-v1';
    var MAX_LEN = 500;
    var MAX_TURNS = 10;
    var history = [];
    var busy = false;

    try { history = JSON.parse(sessionStorage.getItem(STORE)) || []; } catch (e) { history = []; }

    var save = function () {
        try { sessionStorage.setItem(STORE, JSON.stringify(history.slice(-MAX_TURNS * 2))); } catch (e) { /* sin storage */ }
    };

    // Texto plano siempre (nunca innerHTML con lo que devuelve el modelo).
    // Se convierten en link solo las URLs http(s) y los emails.
    var linkify = function (el, text) {
        var re = /(https?:\/\/[^\s)]+|[\w.+-]+@[\w-]+\.[\w.-]+)/g;
        var last = 0;
        var m;
        while ((m = re.exec(text)) !== null) {
            el.appendChild(document.createTextNode(text.slice(last, m.index)));
            var raw = m[0].replace(/[.,;:]+$/, '');
            var a = document.createElement('a');
            a.textContent = raw;
            if (raw.indexOf('@') > -1 && raw.indexOf('http') !== 0) {
                a.href = 'mailto:' + raw;
            } else {
                a.href = raw;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
            }
            el.appendChild(a);
            last = m.index + raw.length;
            re.lastIndex = last;
        }
        el.appendChild(document.createTextNode(text.slice(last)));
    };

    var bubble = function (role, text, extra) {
        var p = document.createElement('p');
        p.className = 'vg-msg vg-msg--' + (role === 'user' ? 'user' : 'bot') + (extra ? ' ' + extra : '');
        // Quita el markdown más común que a veces devuelve el modelo
        linkify(p, String(text).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*]\s+/gm, '• '));
        log.appendChild(p);
        log.scrollTop = log.scrollHeight;
        return p;
    };

    var render = function () {
        log.innerHTML = greeting;
        history.forEach(function (m) { bubble(m.role, m.text); });
        if (suggestions) { suggestions.hidden = history.length > 0; }
    };

    var open = function () {
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        root.classList.add('is-open');
        log.scrollTop = log.scrollHeight;
        input.focus();
    };

    var close = function () {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        root.classList.remove('is-open');
        toggle.focus();
    };

    var setBusy = function (value) {
        busy = value;
        send.disabled = value;
        input.disabled = value;
        root.classList.toggle('is-busy', value);
    };

    var ask = function (question) {
        question = String(question || '').trim().slice(0, MAX_LEN);
        if (!question || busy) { return; }

        open();
        if (suggestions) { suggestions.hidden = true; }
        history.push({ role: 'user', text: question });
        save();
        bubble('user', question);
        var typing = bubble('bot', 'Escribiendo…', 'vg-msg--typing');
        setBusy(true);

        fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: history.slice(-MAX_TURNS * 2) })
        })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                    if (!res.ok || !data.reply) {
                        var err = new Error(data.error || 'error');
                        err.status = res.status;
                        throw err;
                    }
                    return data.reply;
                });
            })
            .then(function (reply) {
                typing.remove();
                history.push({ role: 'model', text: reply });
                save();
                bubble('model', reply);
            })
            .catch(function (err) {
                typing.remove();
                // La pregunta que falló no queda en el historial
                history.pop();
                save();
                var msg = err.status === 429
                    ? 'Llegaste al límite de preguntas por ahora. Probá de nuevo en un rato'
                    : 'No pude responder en este momento';
                bubble('model', msg + (email ? '. También podés escribirle a ' + email + '.' : '.'), 'vg-msg--error');
            })
            .then(function () {
                setBusy(false);
                input.focus();
            });
    };

    toggle.addEventListener('click', function () {
        if (panel.hidden) { open(); } else { close(); }
    });
    root.querySelector('[data-vg-chat-close]').addEventListener('click', close);
    root.querySelector('[data-vg-chat-reset]').addEventListener('click', function () {
        history = [];
        save();
        render();
        input.focus();
    });

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = input.value;
        input.value = '';
        ask(q);
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !panel.hidden) { close(); }
    });

    // Preguntas sugeridas (en el panel y en la presentación)
    document.addEventListener('click', function (e) {
        var chip = e.target.closest && e.target.closest('[data-question]');
        if (chip) { ask(chip.dataset.question); }
    });

    // Caja "Preguntale a mi agente de IA" de la presentación
    var hero = document.querySelector('[data-vg-ask]');
    if (hero) {
        hero.addEventListener('submit', function (e) {
            e.preventDefault();
            var field = hero.querySelector('input');
            var q = field.value;
            field.value = '';
            if (q.trim()) { ask(q); } else { open(); }
        });
    }

    render();
})();
