(() => {
  const selector = '[data-warranty-form]';

  function setupPhone(form) {
    const lib = window.W26Phone;
    const input = form.elements.phone;
    const toggle = form.querySelector('[data-dial]');
    const panel = form.querySelector('.w-countries');
    const search = panel.querySelector('input');
    const list = panel.querySelector('[data-country-list]');
    const error = form.querySelector('[data-phone-error]');
    let region = 'JP';
    let manualRegion = false;
    let countries;
    const names = lang => typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames([lang], { type: 'region' }) : { of: code => code };
    const ja = names('ja');
    const dial = code => '+' + lib.getCountryCallingCode(code);

    // Regions sharing a calling code still need distinct flags (e.g. US and CA).
    function paint(button, code, title = '') {
      const svg = window.W26Flags?.[code];
      button.replaceChildren();
      if (svg) {
        const flag = document.createElement('img');
        flag.className = 'w-dial-flag';
        flag.alt = '';
        flag.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        button.append(flag);
      } else {
        button.append(code + ' ');
      }
      button.append(dial(code) + (title ? '　' + title : ''));
      button.setAttribute('aria-label', ja.of(code) + ' ' + dial(code));
    }

    function selectRegion(code) {
      region = code;
      paint(toggle, code);
    }

    function read() {
      const raw = input.value.normalize('NFKC').trim();
      if (!raw) return null;
      if (!lib || !/^\+?[\d\s().ー−-]+$/.test(raw)) return false;
      const number = lib.parsePhoneNumberFromString(raw.replace(/[ー−]/g, '-'), region);
      if (!number?.isValid()) return false;
      if (number.country && number.country !== region) {
        if (manualRegion || !raw.startsWith('+')) return false;
        selectRegion(number.country);
      }
      return '+' + number.countryCallingCode + '-' + number.nationalNumber;
    }

    function validate() {
      const value = read();
      error.hidden = value !== false;
      input.setAttribute('aria-invalid', String(!error.hidden));
      return value;
    }

    function render() {
      if (!countries) {
        const en = names('en');
        countries = lib.getCountries().map(code => ({
          code, title: ja.of(code), keywords: [code, dial(code), ja.of(code), en.of(code)].join(' ').toLowerCase(),
        })).sort((a,b) => a.title.localeCompare(b.title, 'ja'));
      }
      const query = search.value.normalize('NFKC').trim().toLowerCase();
      const items = document.createDocumentFragment();
      for (const { code, title, keywords } of countries) {
        if (!keywords.includes(query)) continue;
        const option = document.createElement('button');
        option.type = 'button';
        option.dataset.region = code;
        option.setAttribute('aria-pressed', String(code === region));
        paint(option, code, title);
        items.append(option);
      }
      list.replaceChildren(items);
      list.scrollTop = 0;
    }

    function close() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }

    toggle.disabled = !lib;
    if (lib) selectRegion(region);
    toggle.addEventListener('click', () => {
      if (!panel.hidden) return close();
      search.value = '';
      render();
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      search.focus();
    });
    search.addEventListener('input', render);
    list.addEventListener('click', event => {
      const code = event.target.closest('[data-region]')?.dataset.region;
      if (!code) return;
      // A previously entered international number must not undo a manual selection.
      manualRegion = true;
      selectRegion(code);
      close();
      input.focus();
      validate();
    });
    panel.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        close();
        toggle.focus();
      } else if (event.target === search && ['Enter','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        list.querySelector('button')?.focus();
      }
    });
    toggle.parentElement.addEventListener('focusout', event => {
      if (!toggle.parentElement.contains(event.relatedTarget)) close();
    });
    input.addEventListener('focus', close);
    input.addEventListener('blur', validate);
    input.addEventListener('input', () => {
      manualRegion = false;
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    });
    form.addEventListener('reset', () => {
      manualRegion = false;
      if (lib) selectRegion('JP');
      error.hidden = true;
      input.removeAttribute('aria-invalid');
      close();
    });
    return validate;
  }

  // Keep the original options and submitted values as the single source of truth.
  function setupDropdown(select, dropdownAbort) {
    const root = select.closest('.w-dropdown');
    const label = root.querySelector('label');
    const anchor = document.createElement('div');
    anchor.className = 'w-picker';
    const trigger = document.createElement('button');
    const list = document.createElement('div');
    trigger.type = 'button';
    trigger.className = 'w-trigger';
    trigger.id = select.id + '-trigger';
    trigger.setAttribute('aria-describedby', select.getAttribute('aria-describedby'));
    list.id = select.id + '-choices';
    list.className = 'w-choices';
    trigger.setAttribute('aria-controls', list.id);
    select.hidden = true;
    label.htmlFor = trigger.id;
    select.after(anchor);
    anchor.append(trigger, list);

    function toggle(open) {
      list.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
      if (open) {
        const rect = trigger.getBoundingClientRect();
        const above = rect.top - (parseFloat(getComputedStyle(trigger).scrollMarginTop) || 0);
        const below = window.innerHeight - rect.bottom;
        anchor.classList.toggle('opens-up', below < list.offsetHeight + 12 && above > below);
        const current = list.children[select.selectedIndex];
        list.scrollTop = current.offsetTop - list.firstElementChild.offsetTop;
        list.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
    }

    function refresh() {
      trigger.classList.toggle('is-placeholder', !select.value);
      trigger.textContent = select.selectedOptions[0]?.text || '';
      Array.from(list.children).forEach((item, index) => {
        item.setAttribute('aria-pressed', String(!!select.value && index === select.selectedIndex));
      });
      toggle(false);
    }

    Array.from(select.options).forEach(option => {
      const item = document.createElement('button');
      item.type = 'button';
      item.textContent = option.text;
      item.disabled = option.disabled;
      item.onclick = () => {
        select.selectedIndex = option.index;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
        trigger.focus();
      };
      list.append(item);
    });
    trigger.onclick = () => toggle(list.hidden);
    root.addEventListener('focusout', event => {
      if (event.relatedTarget && !root.contains(event.relatedTarget)) toggle(false);
    });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        toggle(false);
        trigger.focus();
      } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const next = event.key === 'ArrowDown' ? event.target.nextElementSibling : event.target.previousElementSibling;
        if (list.hidden) toggle(true);
        (event.target === trigger ? list.children[select.selectedIndex] : next)?.focus();
      }
    });
    document.addEventListener('pointerdown', event => {
      if (!list.hidden && !root.contains(event.target)) toggle(false);
    }, { signal: dropdownAbort.signal });
    select.addEventListener('change', refresh);
    select.form.addEventListener('reset', () => queueMicrotask(refresh));
    refresh();
    return trigger;
  }

  function initialize(form) {
    if (!form || form.dataset.ready) return;
    form.dataset.ready = 'true';
    const fields = form.elements;
    const dropdownAbort = new AbortController();
    form.closest('.shopify-section')?.addEventListener('shopify:section:unload', () => dropdownAbort.abort());
    const triggers = new Map([fields.models, fields.channels].map(field => [field, setupDropdown(field, dropdownAbort)]));
    const planCurrent = form.querySelector('[data-plan-current]');

    function syncPlan() {
      if (!planCurrent) return;
      const selected = form.querySelector('input[name="plan"]:checked');
      if (selected?.dataset.planName) planCurrent.textContent = selected.dataset.planName;
    }

    form.addEventListener('reset', () => queueMicrotask(() => {
      fields.plan.value = '3';
      syncPlan();
    }));
    const validatePhone = setupPhone(form);
    const button = form.querySelector('button[type="submit"]');
    const status = form.querySelector('[role="status"]');
    const copy = status.dataset;
    const emailError = form.querySelector('[data-email-error]');
    const proofError = form.querySelector('[data-proof-error]');
    const list = form.querySelector('.w-proofs');
    const files = [];
    const uploaded = new WeakMap();

    function dateRange() {
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
      const [year, month, day] = today.split('-').map(Number);
      const lastDay = new Date(Date.UTC(year - 5, month, 0)).getUTCDate();
      fields.date.min = new Date(Date.UTC(year - 5, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
      fields.date.max = today;
    }
    dateRange();
    fields.date.addEventListener('focus', dateRange);

    const email = fields.email;
    let rejectedEmail = null;

    function validateEmail(show) {
      const value = email.value.trim();
      const valid = value !== rejectedEmail && email.validity.valid &&
        /^[^\s@.]+(?:\.[^\s@.]+)*@[^\s@]+\.(?:[a-zA-Z]{2,}|xn--[a-zA-Z0-9-]+)$/.test(value);
      emailError.hidden = valid || !show;
      email.setAttribute('aria-invalid', String(!emailError.hidden));
      return valid;
    }

    function isEmailError(response) {
      return /e[-_ ]?mail.*(?:invalid|format|incorrect|error|不正|無効)|(?:invalid|incorrect|format|error).*e[-_ ]?mail|メールアドレス.*(?:不正|形式|有効)/i.test(response?.message || '');
    }

    email.addEventListener('input', () => validateEmail(!emailError.hidden));
    email.addEventListener('blur', () => validateEmail(true));
    validateEmail(false);

    function proofMessage(message = '') {
      proofError.textContent = message;
      proofError.hidden = !message;
      fields.proof.setAttribute('aria-invalid', String(!!message));
    }

    function clearFiles() {
      for (const file of files) uploaded.delete(file);
      files.length = 0;
      list.replaceChildren();
      fields.proof.value = '';
      proofMessage();
    }

    function contentType(file) {
      if (!/\.(jpe?g|png)$/i.test(file.name)) return '';
      const expected = /\.png$/i.test(file.name) ? 'image/png' : 'image/jpeg';
      const mime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
      return !mime || mime === 'application/octet-stream' || mime === expected ? expected : '';
    }

    function addProof(file) {
      const item = document.createElement('div');
      item.className = 'w-proof';
      const img = new Image();
      img.alt = '';
      const url = URL.createObjectURL(file);
      img.onload = img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
      item.append(img);
      const name = document.createElement('span');
      name.title = name.textContent = file.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', file.name + ' を削除');
      remove.addEventListener('click', () => {
        files.splice(files.indexOf(file), 1);
        uploaded.delete(file);
        item.remove();
        proofMessage();
        sync();
        fields.proof.focus();
      });
      item.append(name, remove);
      list.append(item);
      files.push(file);
    }

    fields.proof.addEventListener('change', () => {
      const batch = Array.from(fields.proof.files);
      fields.proof.value = '';
      if (files.length + batch.length > 5 || batch.some(file => file.size > 10 * 1024 * 1024)) {
        return proofMessage(copy.limit);
      }
      if (batch.some(file => !file.size || !contentType(file))) {
        return proofMessage(copy.file);
      }
      proofMessage();
      for (const file of batch) {
        if (!files.some(f => f.name === file.name && f.lastModified === file.lastModified && f.size === file.size)) addProof(file);
      }
    });

    function sync() {
      syncPlan();
      const channel = fields.channels.value;
      const orderRequired = ['Shopify', 'Amazon'].includes(channel);
      fields.order.required = orderRequired;
      fields.order.disabled = channel === 'JDLFD';
      fields.order.placeholder = fields.order.disabled ? fields.order.dataset.offlinePlaceholder : '';
      if (fields.order.disabled) fields.order.value = '';
      form.querySelector('[data-required]').hidden = !orderRequired;
      fields.proof.disabled = orderRequired;
      if (orderRequired) clearFiles();
      fields.proof.required = !orderRequired && !files.length;
      fields.proof.closest('.w-file').hidden = orderRequired;
      status.classList.remove('is-success');
      status.textContent = '';
    }

    const errors = {
      user_sys_phone_invalid: [fields.phone, copy.phoneInvalid],
      user_sys_order_no_invalid: [fields.order, copy.orderInvalid],
      user_sys_order_no_exist: [fields.order, copy.duplicate],
      user_sys_product_sn_invalid: [fields.serial, copy.snInvalid],
      user_sys_order_status_invalid: [fields.order, copy.orderStatus],
      user_sys_order_expired: [fields.order, copy.expired],
    };

    // Use the same inline message for client validation and API rejections.
    function errorFor(field) {
      return document.getElementById(field.getAttribute('aria-describedby'));
    }

    function clearError(field) {
      errorFor(field).hidden = true;
      field.removeAttribute('aria-invalid');
      triggers.get(field)?.removeAttribute('aria-invalid');
    }

    function showError(field, message) {
      if (field.disabled) return;
      status.textContent = '';
      const error = errorFor(field);
      if (message) error.textContent = message;
      error.hidden = false;
      field.setAttribute('aria-invalid', 'true');
      const trigger = triggers.get(field);
      trigger?.setAttribute('aria-invalid', 'true');
      const target = trigger || field;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
    }

    for (const field of [fields.name, fields.date, fields.models, fields.channels, fields.order, fields.serial, fields.consent]) {
      field.addEventListener('input', () => clearError(field));
    }
    fields.channels.addEventListener('change', () => clearError(fields.order));
    form.addEventListener('reset', () => {
      rejectedEmail = null;
      form.querySelectorAll('[aria-describedby]').forEach(clearError);
    });

    async function upload(file) {
      if (uploaded.has(file)) return uploaded.get(file);
      const sign = await window.UlikeCommon.sendUlikeApi('/user/uploadSign', {
        scene: 'APPLY_WARRANTY',
        fileName: file.name,
        contentType: contentType(file),
        size: file.size,
      });
      const { uploadUrl, fileKey } = sign?.data || {};
      if (!uploadUrl || !fileKey) throw new Error('Missing upload signature');
      const result = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType(file) },
        body: file,
      });
      if (!result.ok) throw new Error('Upload failed');
      uploaded.set(file, fileKey);
      return fileKey;
    }

    form.addEventListener('change', sync);
    sync();
    button.disabled = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;
      const data = new FormData(form);
      const value = key => data.get(key)?.trim() || '';
      dateRange();
      if (!value('name')) return showError(fields.name);
      if (!validateEmail(true)) return showError(email);
      const phone = validatePhone();
      if (phone === false) return showError(fields.phone, copy.phoneInvalid);
      if (!fields.date.validity.valid) return showError(fields.date);
      if (!value('models')) return showError(fields.models);
      if (!value('channels')) return showError(fields.channels);
      if (fields.order.required && !value('order')) return showError(fields.order, copy.orderInvalid);
      if (!/^[A-Za-z0-9]{8,30}$/.test(value('serial'))) return showError(fields.serial, copy.snInvalid);
      if (!fields.proof.disabled && !files.length) return showError(fields.proof, copy.file);
      if (!fields.consent.checked) return showError(fields.consent);

      const payload = {
        userEmail: value('email').replace(/\s/g, ''),
        firstName: value('name'),
        lastName: 'jp',
        userPhone: phone,
        orderChannel: value('channels'),
        productTitle: value('models'),
        orderNo: value('order'),
        productSn: value('serial'),
        fileKeyList: [],
        remark: '',
        extend: {
          purchaseDate: value('date'),
          newsletter: data.has('newsletter'),
          serviceInfo: { year: (Number(value('plan')) - 2) + '_year' },
        },
      };

      const label = button.textContent;
      button.disabled = true;
      button.textContent = copy.busy;
      form.setAttribute('aria-busy', 'true');
      form.inert = true;
      proofMessage();
      let response;
      try {
        for (const file of files) payload.fileKeyList.push(await upload(file));
        response = await window.UlikeCommon.sendUlikeApi('/user/submitWarrantyApply', payload);
      } catch (error) {
        const uploadFailed = payload.fileKeyList.length < files.length;
        if (uploadFailed) {
          proofMessage(copy.uploadError);
          return;
        }
        response = error?.xhr?.responseJSON || error;
      } finally {
        form.inert = false;
        button.disabled = false;
        button.textContent = label;
        form.removeAttribute('aria-busy');
      }

      if (response?.code !== 0) {
        const key = typeof response?.code === 'string' && response.code.startsWith('user_sys_')
          ? response.code : response?.message;
        const error = errors[key];
        if (key === 'user_sys_email_invalid' || (!error && isEmailError(response))) {
          rejectedEmail = payload.userEmail;
          return showError(email);
        }
        if (Array.isArray(error) && !error[0].disabled) showError(...error);
        else status.textContent = copy.error;
        return;
      }
      rejectedEmail = null;
      form.reset();
      clearFiles();
      validateEmail(false);
      sync();
      status.classList.add('is-success');
      status.textContent = copy.success;
      form.parentElement.querySelector('.w-result')?.showModal?.();
    });
  }

  document.querySelectorAll(selector).forEach(initialize);
  if (window.warrantyForm2026Bound) return;
  window.warrantyForm2026Bound = true;
  document.addEventListener('shopify:section:load', event => {
    initialize(event.target.querySelector(selector));
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-warranty-plan]');
    if (!link) return;
    const form = document.querySelector(selector);
    if (!form) return;
    form.elements.plan.value = link.dataset.warrantyPlan;
    form.dispatchEvent(new Event('change'));
  });
})();
