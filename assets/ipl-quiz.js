if (!customElements.get('ipl-quiz')) {
  customElements.define('ipl-quiz', class extends HTMLElement {
    connectedCallback() {
      this.events?.abort();
      this.events = new AbortController();
      const { signal } = this.events;
      const all = (selector) => Array.from(this.querySelectorAll(selector));
      const steps = all('[data-step]');
      const questions = all('.iq-question');
      const rules = all('[data-rule]').map((node) => JSON.parse(node.dataset.rule));
      const form = this.querySelector('form');
      const email = form.querySelector('[type=email]');
      const consent = form.querySelector('[data-consent]');
      const subscribe = form.querySelector('[data-subscribe]');
      const error = form.querySelector('[role=alert]');
      const submit = form.querySelector('[type=submit]');
      const editor = this.dataset.editor === 'true' || window.Shopify?.designMode;
      // Match the site's shared GA event format. Never pass answers or email.
      const track = (event, operating, label = '') => {
        if (editor || signal.aborted) return;
        const name = 'ipl_quiz_' + event;
        try {
          window.UlikeCommon.commonGtmEvent(name, operating, label);
        } catch {
          (window.dataLayer ||= []).push({ event: name, operating, label });
        }
      };
      const find = (key) => steps.find((node) => node.dataset.step === key);
      let current = find('intro');
      let result;
      let busy = false;
      const stepLabel = () => 'step_' + (questions.indexOf(current) + 1);
      track('view', 'show');
      const show = (node) => {
        current = node || find('unknown');
        steps.forEach((step) => { step.hidden = step !== current; });
        this.querySelector('[data-footer]').hidden = !current.matches('.iq-email, .iq-result, .iq-faq');
        if (questions.includes(current)) track('step_view', 'show', stepLabel());
        if (current === find('email')) track('email_view', 'show');
        if (current.matches('.iq-result, .iq-stop')) {
          track('result_view', 'show', current.dataset.product || 'no_product');
        }
        current.focus({ preventScroll: true });
        this.scrollIntoView({ block: 'start' });
      };
      const tab = (category) => {
        all('[data-tab]').forEach((button) => {
          button.setAttribute('aria-pressed', String(button.dataset.tab === category));
        });
        all('[data-category]').forEach((item) => { item.hidden = item.dataset.category !== category; });
      };
      tab('one');
      const messages = {
        empty: 'メールアドレスを入力してください',
        invalid: '有効なメールアドレスを入力してください！',
        repeat: 'このメールアドレスは既に登録されています。別のメールアドレスをご利用ください。',
        system: 'システム異常です。しばらくしてからもう一度お試しください。',
      };
      const showSubscriptionError = (response, reason) => {
        const message = response?.message;
        const repeated = message === 'user_subscribe_email_repeat';
        const localized = typeof message === 'string' && /[ぁ-んァ-ン]/.test(message);
        error.textContent = repeated ? messages.repeat : (localized ? message : messages.system);
        email.setAttribute('aria-invalid', String(repeated));
        console.warn('[IPL quiz] Subscription failed', { reason, code: response?.code });
      };
      const validEmail = () => email.validity.valid && /@[^@\s]+\.[^@\s]+$/.test(email.value);
      const updateForm = (event) => {
        if (event?.target === email && /\s/.test(email.value)) {
          email.value = email.value.replace(/\s+/g, '');
        }
        const valid = validEmail();
        submit.disabled = busy || !valid || !consent.checked;
        const invalid = !valid && (email.value !== '' || event?.target === email);
        email.setAttribute('aria-invalid', String(invalid));
        error.textContent = invalid ? (email.value ? messages.invalid : messages.empty) : '';
      };
      updateForm();
      form.addEventListener('input', updateForm, { signal });
      this.addEventListener('change', ({ target }) => {
        if (target.matches('[type=radio]')) target.closest('.iq-question').querySelector('[role=alert]').hidden = true;
      }, { signal });

      this.addEventListener('click', ({ target }) => {
        if (busy) return;
        if (target.closest('.iq-product a')) track('buy_click', 'click', current.dataset.product);
        const button = target.closest('button');
        if (!button) return;
        if (button.dataset.tab) tab(button.dataset.tab);
        const index = questions.indexOf(current);
        switch (button.dataset.action) {
          case 'start':
            track('start', 'click');
            show(questions[0]);
            break;
          case 'back':
            track('back', 'click', index < 0 ? 'email' : stepLabel());
            show(current === find('email') ? questions.at(-1) : questions[index - 1] || find('intro'));
            break;
          case 'next':
            if (!current.querySelector('input:checked')) {
              current.querySelector('[role=alert]').hidden = false;
              current.querySelector('input')?.focus();
              return;
            }
            track('step_complete', 'next', stepLabel());
            if (current.dataset.step === 'age' && current.querySelector(':checked').value === 'v1') {
              result = find('minor');
              track('complete', 'success');
              show(result);
              return;
            }
            show(questions[index + 1] || find('email'));
            break;
          case 'faq':
            track('faq_click', 'click');
            result = current;
            show(find('faq'));
            break;
          case 'previous':
            if (result) show(result);
            else if (current === find('faq')) show(find('intro'));
            else current.querySelector('[role=status]').textContent = '診断結果がありません。まずは診断を始めてください。';
            break;
          case 'restart':
            track('restart', 'click');
            all('input[type=radio]').forEach((input) => { input.checked = false; });
            all('.iq-question [role=alert]').forEach((item) => { item.hidden = true; });
            form.reset();
            updateForm();
            find('intro').querySelector('[role=status]').textContent = '';
            show(find('intro'));
            break;
          default:
            break;
        }
      }, { signal });

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (busy || submit.disabled || !validEmail() || !consent.checked) return;
        const answers = Object.fromEntries(questions.map((question) => [
          question.dataset.step, question.querySelector(':checked')?.value,
        ]));
        const key = window.matchIplQuiz(answers, rules);
        const candidates = steps.filter((step) => step.dataset.step === key);
        const match = candidates.length === 1 ? candidates[0] : null;
        const nextResult = match && (!match.matches('.iq-result') || match.dataset.product || editor)
          ? match : find('unknown');

        if (subscribe.checked && !editor && key !== 'minor') {
          busy = true;
          Array.from(form.elements).forEach((control) => { control.disabled = true; });
          let timeout;
          try {
            const raw = await Promise.race([
              window.UlikeCommon.sendUlikeApi('/user/userSubscribe', {
                userEmail: email.value,
                since: 'USER_SUBSCRIBE',
                tags: ['pop_up_subscribe'],
              }),
              new Promise((resolve, reject) => {
                timeout = setTimeout(() => reject(new Error('timeout')), 15000);
              }),
            ]);
            if (signal.aborted) return;
            const response = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (String(response?.code) !== '0') {
              showSubscriptionError(response, 'api');
              return;
            }
          } catch (failure) {
            if (signal.aborted) return;
            const reason = failure?.xhr ? 'HTTP ' + failure.xhr.status : failure?.name;
            showSubscriptionError(failure?.xhr?.responseJSON, failure?.message === 'timeout' ? 'timeout' : reason);
            return;
          } finally {
            clearTimeout(timeout);
            busy = false;
            Array.from(form.elements).forEach((control) => { control.disabled = false; });
          }
          try {
            localStorage.setItem('ulike-subscribed', 'true');
          } catch {
            // Storage can be blocked even after a successful subscription.
          }
          track('subscribe', 'success');
        }
        if (signal.aborted) return;
        result = nextResult;
        form.reset();
        updateForm();
        track('complete', 'success');
        show(result);
      }, { signal });

      if (editor) {
        // Preview steps with no associated block from the section settings.
        const preview = this.dataset.preview;
        if (preview && preview !== 'intro') show(find(preview));
        this.addEventListener('shopify:block:select', ({ target }) => {
          if (target.dataset.category) {
            show(find('faq'));
            tab(target.dataset.category);
            target.open = true;
            target.scrollIntoView({ block: 'center' });
          } else if (target.dataset.rule) {
            show(find(JSON.parse(target.dataset.rule).target));
          } else if (target.dataset.step) {
            show(target);
          }
        }, { signal });
      }
    }

    disconnectedCallback() {
      this.events?.abort();
    }
  });
}
