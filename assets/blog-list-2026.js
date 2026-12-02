(() => {
  const mobilePageSize = 4;
  // 与 main-blog.liquid 中 Shopify 每页输出的文章数一致。
  const desktopPageSize = 9;
  const maxConcurrentRequests = 4;
  const mobileQuery = window.matchMedia('(max-width: 767px)');
  const initialized = new WeakSet();

  function init(section) {
    if (initialized.has(section)) return;
    const grid = section.querySelector('.blog-2026__grid');
    const mobileNav = section.querySelector('[data-mobile-pagination]');
    if (!grid || !mobileNav) return;
    initialized.add(section);

    const sectionId = section.dataset.blogSection;
    const serverPage = Number(grid.dataset.serverPage) || 1;
    const articleCount = Number(grid.dataset.items) || 0;
    const featuredInFeed = section.dataset.featuredInFeed === 'true';
    const mobilePages = Math.ceil(articleCount / mobilePageSize);
    const desktopPages = Math.max(1, Math.ceil((articleCount - Number(featuredInFeed)) / desktopPageSize));
    const desktopNav = section.querySelector('[data-desktop-pagination]');
    const serverPages = Number(grid.dataset.pages);
    let sortedFeedPromise;
    let featuredTemplate = section.querySelector('[data-blog-featured]');
    let requestNumber = 0;

    function pageUrl(page, mobile) {
      const url = new URL(window.location.href);
      url.searchParams.delete('page');
      url.searchParams.delete('mobile_page');
      if (page > 1) url.searchParams.set(mobile ? 'mobile_page' : 'page', String(page));
      return url;
    }

    function requestedPage() {
      const value = Number(new URL(window.location.href).searchParams.get('mobile_page'));
      return Number.isInteger(value) && value >= 1 ? Math.min(value, mobilePages) : 1;
    }

    async function getServerPage(page) {
      if (page === serverPage) return readPage(section, grid, page);
      const url = new URL(window.location.href);
      url.searchParams.delete('mobile_page');
      url.searchParams.set('page', String(page));
      url.searchParams.set('section_id', sectionId);
      const response = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout?.(10000) });
      if (!response.ok) throw new Error('Blog articles could not be loaded');
      const html = new DOMParser().parseFromString(await response.text(), 'text/html');
      const remoteSection = html.querySelector('[data-blog-section]');
      const remoteGrid = remoteSection?.querySelector('.blog-2026__grid');
      if (!remoteGrid) throw new Error('Blog article section was missing');
      if (Number(remoteGrid.dataset.serverPage) !== page) throw new Error('Unexpected blog page');
      return readPage(remoteSection, remoteGrid, page);
    }

    function readPage(container, pageGrid, page) {
      const cards = Array.from(pageGrid.children);
      if (page === 1) {
        featuredTemplate = container.querySelector('[data-blog-featured]');
        if (featuredInFeed && featuredTemplate) {
          // Liquid 已把这篇文章移到大卡位置，先放回列表才能和其他页一起排序。
          cards.unshift(featuredTemplate.querySelector('[data-article-id]'));
        }
      }
      return cards;
    }

    async function loadFeed() {
      const cards = [];
      // 收齐所有页再排序，旧文章更新后才能跨页排到前面。分批请求以控制并发。
      for (let first = 1; first <= serverPages; first += maxConcurrentRequests) {
        const requests = [];
        const last = Math.min(first + maxConcurrentRequests - 1, serverPages);
        for (let page = first; page <= last; page++) {
          requests.push(getServerPage(page));
        }
        const pages = await Promise.all(requests);
        for (const pageCards of pages) cards.push(...pageCards);
      }
      return cards.sort((a, b) => Number(b.dataset.updatedAt) - Number(a.dataset.updatedAt));
    }

    function cloneCard(card, featured) {
      const copy = card.cloneNode(true);
      copy.classList.toggle('blog-2026__card--featured', featured);
      const image = copy.querySelector('img[sizes]');
      if (image && featuredInFeed) {
        image.sizes = featured
          ? '(max-width: 767px) 100vw, (max-width: 1599px) 56vw, 920px'
          : '(max-width: 767px) calc(100vw - 48px), (max-width: 1599px) 31vw, 480px';
      }
      return copy;
    }

    function renderNavigation(page, mobile) {
      const nav = mobile ? mobileNav : desktopNav;
      if (!nav) return;
      const pageCount = mobile ? mobilePages : desktopPages;
      if (pageCount <= 1) {
        nav.hidden = true;
        return;
      }
      function link(target, attributes, content) {
        const url = pageUrl(target, mobile);
        const href = (url.pathname + url.search).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        const mobileData = mobile ? ` data-mobile-page="${target}"` : '';
        return `<a href="${href}"${mobileData} ${attributes}>${content}</a>`;
      }
      const numbers = new Set([1, pageCount, page - 1, page, page + 1]);
      const visible = Array.from(numbers).filter(value => value >= 1 && value <= pageCount).sort((a, b) => a - b);
      let numberMarkup = '';
      let previous = 0;
      for (const number of visible) {
        if (number - previous > 1) numberMarkup += '<span aria-hidden="true">…</span>';
        numberMarkup += number === page
          ? `<span aria-current="page">${number}</span>`
          : link(number, `aria-label="${number} ページへ"`, number);
        previous = number;
      }
      const arrow = `<img src="${section.dataset.paginationArrow}" alt="" width="5" height="9">`;
      const prev = page > 1
        ? link(page - 1, 'class="blog-2026__page-direction blog-2026__page-direction--prev" rel="prev"', arrow + '前のページ')
        : '';
      const next = page < pageCount
        ? link(page + 1, 'class="blog-2026__page-direction" rel="next"', '次のページ' + arrow)
        : '';
      nav.innerHTML = `${prev}<div class="blog-2026__page-numbers">${numberMarkup}</div>${next}`;
      nav.hidden = false;
    }

    async function showPage(page, pushHistory = false) {
      const mobile = mobileQuery.matches;
      const request = ++requestNumber;
      grid.setAttribute('aria-busy', 'true');
      try {
        // 翻页和切换屏幕宽度共用一次加载；请求失败后允许重试。
        sortedFeedPromise ??= loadFeed().catch(error => {
          sortedFeedPromise = undefined;
          throw error;
        });
        const feed = await sortedFeedPromise;
        // 等待期间用户可能再次翻页，只渲染最后一次请求的页面。
        if (request !== requestNumber) return;

        const pageSize = mobile ? mobilePageSize : desktopPageSize;
        // article 和 news 首页的第一篇已显示为大卡，网格从第二篇接着排。
        const extraFeatured = !mobile && featuredInFeed ? 1 : 0;
        const start = page === 1 ? Number(featuredInFeed) : (page - 1) * pageSize + extraFeatured;
        const end = page * pageSize + extraFeatured;
        let featured = section.querySelector('[data-blog-featured]');
        if (page === 1 && featuredTemplate) {
          if (!featured) {
            featured = featuredTemplate.cloneNode(true);
            grid.before(featured);
          }
          if (featuredInFeed && feed.length) {
            const currentCard = featured.querySelector('[data-article-id]');
            if (currentCard.dataset.articleId !== feed[0].dataset.articleId) {
              currentCard.replaceWith(cloneCard(feed[0], true));
            }
          }
        }
        if (featured) featured.hidden = page !== 1;
        // 顺序一致时保留 Liquid 的原始节点，避免图片和卡片在首屏重新绘制。
        const pageCards = feed.slice(start, end);
        const sameOrder = grid.children.length === pageCards.length &&
          pageCards.every((card, index) => card.dataset.articleId === grid.children[index].dataset.articleId);
        if (!sameOrder) grid.replaceChildren(...pageCards.map(card => cloneCard(card, false)));
        if (mobile || featuredInFeed) renderNavigation(page, mobile);
        if (!mobile) mobileNav.hidden = true;
        section.classList.toggle('blog-2026--mobile-ready', mobile);
        if (pushHistory) {
          window.history.pushState({ mobileBlogPage: page }, '', pageUrl(page, true));
          section.scrollIntoView({ block: 'start' });
        }
      } catch (error) {
        console.error(error);
      } finally {
        if (request === requestNumber) {
          grid.removeAttribute('aria-busy');
          // 首次渲染成功或请求失败回退后统一显示，后续翻页不再隐藏列表。
          grid.closest('.blog-2026__inner').removeAttribute('data-blog-pending');
        }
      }
    }

    mobileNav.addEventListener('click', event => {
      const link = event.target.closest('[data-mobile-page]');
      if (!link) return;
      event.preventDefault();
      showPage(Number(link.dataset.mobilePage), true);
    });
    function renderCurrentPage() {
      showPage(mobileQuery.matches ? requestedPage() : Math.min(serverPage, desktopPages));
    }
    window.addEventListener('popstate', renderCurrentPage);
    mobileQuery.addEventListener('change', renderCurrentPage);
    renderCurrentPage();
  }

  function initAll() {
    document.querySelectorAll('.blog-2026[data-blog-section]').forEach(init);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
  document.addEventListener('shopify:section:load', initAll);
})();
