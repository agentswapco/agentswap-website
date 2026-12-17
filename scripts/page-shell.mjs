/* HTML shell shared by generated pages: head, navigation, main column and footer.
 * Exports: escapeHtml, renderPage. Dependencies: none; hand-written pages repeat the same markup. */
// @ts-check

const ORIGIN = 'https://agentswap.co';

/** @param {unknown} text */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

/** @typedef {{ path: string, title: string, description: string, heading: string, crumb: string, summary: string,
 *   body: string, type?: string, layout?: string, styles?: string[], scripts?: string[], jsonLd?: object, noindex?: boolean }} Page */

/** @param {object} data */
function renderJsonLd(data) {
  const json = JSON.stringify(data);
  if (json.includes('<')) throw new Error('Structured data must not contain markup');
  return `\n    <script type="application/ld+json">${json}</script>`;
}

/** @param {Page} page */
function renderHead(page) {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const url = ORIGIN + page.path;
  const styles = (page.styles ?? []).map((href) => `\n    <link rel="stylesheet" href="${href}">`).join('');
  const scripts = (page.scripts ?? []).map((src) => `\n    <script type="module" src="${src}"></script>`).join('');
  return `    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${description}">${page.noindex ? '\n    <meta name="robots" content="noindex">' : ''}
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:type" content="${page.type ?? 'website'}">
    <meta property="og:url" content="${url}">
    <title>${title}</title>
    <link rel="canonical" href="${url}">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="stylesheet" href="/css/style.css">
    <link rel="stylesheet" href="/css/tools.css">${styles}${scripts}${page.jsonLd ? renderJsonLd(page.jsonLd) : ''}`;
}

const NAV = `      <nav class="site-nav" aria-label="Main navigation">
        <div class="site-nav-inner">
          <a class="site-brand" href="/"><img src="/brand/mark.svg" width="24" height="24" alt=""> AgentSwap</a>
          <a href="https://docs.agentswap.co/">docs</a>
          <a href="/docs/api">api</a>
          <a href="/docs/cli">cli &amp; mcp</a>
          <a href="/docs/chains">chains</a>
          <a href="/tools/">tools</a>
          <a href="/guides/">guides</a>
          <a href="/dex/">dex data</a>
          <a class="text-green" href="https://app.agentswap.co/">launch app &rarr;</a>
        </div>
      </nav>`;

const FOOTER = `      <footer class="site-footer">AgentSwap &mdash; your proxy, your agent, your rules &mdash; <a href="https://docs.agentswap.co/">documentation</a> &mdash; <a href="https://research.agentswap.co/">research</a> &mdash; <a href="https://x.com/agentswapco" aria-label="AgentSwap on X">X</a></footer>`;

/** @param {Page} page @returns {string} */
export function renderPage(page) {
  return `<!-- ${page.summary} -->
<!doctype html>
<html lang="en">
  <head>
${renderHead(page)}
  </head>
  <body${page.layout ? ` class="${page.layout}"` : ''}>
    <a class="skip-link" href="#main">Skip to content</a>
    <div class="site-shell">
${NAV}
      <main id="main" class="prose">
        <div class="docs-path">${page.crumb}</div>
        <h1 class="page-title"><span aria-hidden="true"># </span>${escapeHtml(page.heading)}</h1>
${page.body}
      </main>
${FOOTER}
    </div>
  </body>
</html>
`;
}
