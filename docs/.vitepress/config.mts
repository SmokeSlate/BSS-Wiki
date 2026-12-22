import { defineConfig } from 'vitepress'

const siteUrl = 'https://wiki.mbf.tools'

export default defineConfig({
  title: 'Beat Saber Modding Wiki',
  description: 'Step-by-step guides for modding Beat Saber on Meta Quest and PC — MBF Launcher, BSManager, custom songs, custom sabers, recommended mods, and troubleshooting.',
  lang: 'en-US',

  srcDir: '.',
  outDir: '../dist',

  // Always dark — site is designed as dark-only
  appearance: 'force-dark',

  srcExclude: ['support.md', '_sidebar.md'],


  ignoreDeadLinks: [
    /\/modPacks\//,
    /\/support/,
  ],

  head: [
    ['script', { 'defer': '', 'src': 'https://umami.smke.gg/script.js', 'data-website-id': '6340f062-7201-4171-988e-66b5c1ce3f1d', 'data-domains': 'wiki.mbf.tools', 'data-exclude-search': 'true', 'data-exclude-hash': 'true', 'data-do-not-track': 'true' }],
    ['script', {}, `if (location.hostname === 'wiki.sm0ke.org') location.replace('https://wiki.mbf.tools' + location.pathname + location.search + location.hash)`],
    ['link', { rel: 'icon', href: '/assets/logo.png' }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' }],
    ['link', { rel: 'manifest', href: '/site.webmanifest' }],
    ['meta', { name: 'keywords', content: 'modding, beat saber, meta, oculus, quest 3, quest 2, quest 3s, wiki, tutorial, vr, game, custom, maps, custom sabers, custom maps, mods, standalone, no pc, pc, MBF, MBF Tools' }],
    ['meta', { name: 'robots', content: 'index, follow' }],
    ['meta', { name: 'author', content: 'Sm0ke' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:image', content: 'https://wiki.mbf.tools/assets/logo.png' }],
    ['meta', { property: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { property: 'twitter:image', content: 'https://wiki.mbf.tools/assets/logo.png' }],
    ['script', { async: '', src: 'https://www.googletagmanager.com/gtag/js?id=G-NDRRR0YEW9' }],
    ['script', {}, `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-NDRRR0YEW9');`],
    // Redirect old Docsify hash routes (/#/quest → /quest, etc.)
    ['script', {}, `(function(){var h=location.hash;if(h.startsWith('#/')&&/^[a-z0-9]/i.test(h.slice(2))){location.replace(h.slice(1).split('?')[0]||'/');}})()`],
  ],

  transformPageData(pageData) {
    if (pageData.relativePath === '404.md') return

    // Match the .html URLs already used by the sitemap and internal links.
    // GitHub Pages also serves extensionless URLs, so declare one preferred URL.
    const path = pageData.relativePath
      .replace(/(^|\/)index\.md$/, '$1')
      .replace(/\.md$/, '.html')
    const canonicalUrl = new URL(path, `${siteUrl}/`).href

    pageData.frontmatter.head ??= []
    pageData.frontmatter.head.push(
      ['link', { rel: 'canonical', href: canonicalUrl }],
      ['meta', { property: 'og:url', content: canonicalUrl }],
    )
  },

  themeConfig: {
    logo: '/assets/logo.png',
    siteTitle: 'Beat Saber Standalone Wiki',

    nav: [
      { text: 'Quest', link: '/preQuest' },
      { text: 'PC', link: '/prePC' },
      { text: 'FAQ', link: '/faq' },
      { text: 'Support Chat', link: 'https://chat.mbf.tools/' },
      { text: 'Discord', link: 'https://d.sm0ke.org' },
    ],

    // Flat sidebar — closer to the original Docsify layout
    sidebar: [
      {
        text: 'Preparations',
        items: [
          { text: 'Quest', link: '/preQuest' },
          { text: 'PC', link: '/prePC' },
        ],
      },
      {
        text: 'Quest Modding',
        link: '/quest',
        items: [
          { text: 'Mods Before Friday', link: '/quest#mods-before-friday' },
          { text: 'MBF Launcher', link: '/quest#mbf-launcher' },
          { text: 'MBF Tools App', link: '/mbftools' },
          { text: 'Recommended Mods', link: '/modsQuest' },
        ],
      },
      {
        text: 'PC Modding',
        link: '/pc',
        items: [
          { text: 'BSManager', link: '/pc#bsmanager' },
          { text: 'Custom Songs', link: '/pc#install-custom-songs' },
          { text: 'Troubleshooting', link: '/pc#troubleshooting' },
          { text: 'Recommended Mods', link: '/modsPC' },
        ],
      },
      {
        text: 'Support',
        items: [
          { text: 'FAQ', link: '/faq' },
          { text: 'Support Chat', link: 'https://chat.mbf.tools/' },
          { text: 'Discord ↗', link: 'https://d.sm0ke.org' },
        ],
      },
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/SmokeSlate/BSS-Wiki' },
    ],

    editLink: {
      pattern: 'https://github.com/SmokeSlate/BSS-Wiki/edit/main/docs/:path',
      text: '📝 Edit Document',
    },

    search: {
      provider: 'local',
    },

    footer: {
      message: 'Not affiliated with Meta or Beat Games.',
      copyright: 'Made by <a href="https://wiki.mbf.tools" target="_blank">Sm0ke</a>',
    },
  },

  sitemap: {
    hostname: siteUrl,
    // Files in public/ are copied as-is, so VitePress does not discover them.
    // Include the public troubleshooter, not support chat or internal tools.
    transformItems: (items) => [...items, { url: 'fix/' }],
  },
})
