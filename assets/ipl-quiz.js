if (!customElements.get('ipl-quiz')) {
  customElements.define('ipl-quiz', class extends HTMLElement {
    // IDs are independent of storefront copy. Comma-separated options represent a group.
    static match(answers, rules) {
      if (answers.age === 'v1') return 'minor';
      const required = ['age', 'gender', 'skin', 'hair', 'thickness', 'price'];
      if (required.some((key) => !answers[key])) return 'unknown';
      const fields = [...required, 'pregnancy'];
      const match = rules.find((rule) => {
        if (!rule.enabled) return false;
        const criteria = fields.filter((key) => rule[key] && rule[key] !== 'any');
        return criteria.length > 0 && criteria.every((key) => rule[key].split(',').includes(answers[key]));
      });
      return match?.target || 'unknown';
    }

    connectedCallback() {
      this.events?.abort();
      this.events = new AbortController();
      const { signal } = this.events;
      const all = (selector) => Array.from(this.querySelectorAll(selector));
      const steps = new Map();
      for (const step of all('[data-step]')) {
        const key = step.dataset.step;
        // Ambiguous product slots must never select an arbitrary product.
        steps.set(key, steps.has(key) ? null : step);
      }
      const footer = this.querySelector('[data-footer]');
      const tabs = all('[data-tab]');
      const faqItems = all('[data-category]');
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
      let current = this.querySelector('[data-step]:not([hidden])') || steps.get('intro');
      let result;
      let busy = false;
      const stepLabel = () => 'step_' + (questions.indexOf(current) + 1);
      track('view', 'show');
      const show = (node) => {
        current.hidden = true;
        current = node || steps.get('unknown');
        current.hidden = false;
        footer.hidden = !current.matches('.iq-email, .iq-result, .iq-faq');
        footer.toggleAttribute('data-in-card', current !== steps.get('email'));
        if (questions.includes(current)) track('step_view', 'show', stepLabel());
        if (current === steps.get('email')) track('email_view', 'show');
        if (current.matches('.iq-result, .iq-stop')) {
          track('result_view', 'show', current.dataset.product || 'no_product');
        }
        current.focus({ preventScroll: true });
        this.scrollIntoView({ block: 'start' });
      };
      const complete = (key) => {
        const candidate = steps.get(key);
        const available = candidate && (key === 'minor' || candidate.dataset.product || editor);
        result = available ? candidate : steps.get('unknown');
        track('complete', 'success');
        show(result);
      };
      const tab = (category) => {
        tabs.forEach((button) => {
          button.setAttribute('aria-pressed', String(button.dataset.tab === category));
        });
        faqItems.forEach((item) => { item.hidden = item.dataset.category !== category; });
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
            show(current === steps.get('email') ? questions.at(-1) : questions[index - 1] || steps.get('intro'));
            break;
          case 'next': {
            const selected = current.querySelector('input:checked');
            if (!selected) {
              current.querySelector('[role=alert]').hidden = false;
              current.querySelector('input')?.focus();
              return;
            }
            track('step_complete', 'next', stepLabel());
            if (current.dataset.step === 'age' && selected.value === 'v1') {
              complete('minor');
              return;
            }
            show(questions[index + 1] || steps.get('email'));
            break;
          }
          case 'faq':
            track('faq_click', 'click');
            result = current;
            show(steps.get('faq'));
            break;
          case 'previous':
            if (result) show(result);
            else if (current === steps.get('faq')) show(steps.get('intro'));
            else current.querySelector('[role=status]').textContent = '診断結果がありません。まずは診断を始めてください。';
            break;
          case 'restart':
            track('restart', 'click');
            all('input[type=radio]').forEach((input) => { input.checked = false; });
            all('.iq-question [role=alert]').forEach((item) => { item.hidden = true; });
            form.reset();
            updateForm();
            steps.get('intro').querySelector('[role=status]').textContent = '';
            show(steps.get('intro'));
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
        const key = this.constructor.match(answers, rules);
        if (subscribe.checked && !editor && key !== 'minor') {
          busy = true;
          Array.from(form.elements).forEach((control) => { control.disabled = true; });
          try {
            const response = await this.subscribe(email.value);
            if (signal.aborted) return;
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
        form.reset();
        updateForm();
        complete(key);
      }, { signal });

      if (editor) {
        // Preview steps with no associated block from the section settings.
        const preview = this.dataset.preview;
        if (preview && preview !== 'intro') show(steps.get(preview));
        this.addEventListener('shopify:block:select', ({ target }) => {
          if (target.dataset.category) {
            show(steps.get('faq'));
            tab(target.dataset.category);
            target.open = true;
            target.scrollIntoView({ block: 'center' });
          } else if (target.dataset.rule) {
            show(steps.get(JSON.parse(target.dataset.rule).target));
          } else if (target.dataset.step) {
            show(target);
          }
        }, { signal });
      }
    }

    async subscribe(userEmail) {
      let timeout;
      try {
        const raw = await Promise.race([
          window.UlikeCommon.sendUlikeApi('/user/userSubscribe', {
            userEmail,
            since: 'USER_SUBSCRIBE',
            tags: ['pop_up_subscribe'],
          }),
          new Promise((resolve, reject) => {
            timeout = setTimeout(() => reject(new Error('timeout')), 15000);
          }),
        ]);
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } finally {
        clearTimeout(timeout);
      }
    }

    disconnectedCallback() {
      this.events?.abort();
    }
  });
}
