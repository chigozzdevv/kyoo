import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { defineConfig } from 'vite'
import { LandingPage } from './src/landing-page'

// Ship the page as HTML. Hydrate just the review and form preview.
export default defineConfig({
  base: './',
  css: {
    postcss: {
      plugins: [
        {
          // The app has a single desk. Landing previews share its styles, but each
          // has its own container and leaves the host page's global rules intact.
          postcssPlugin: 'kyoo-product-styles',
          Once(root) {
            root.walkRules((rule) => {
              const file = rule.source?.input.file
              if (!file || !/[/\\]src[/\\]ui[/\\](kyoo|extra)\.css$/.test(file)) return
              if (rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes') return
              if (rule.selector.includes('#qa-desk')) {
                rule.selector = rule.selector.replaceAll('#qa-desk', '.kyoo-product')
              } else {
                rule.remove()
              }
            })
          },
        },
      ],
    },
  },
  plugins: [
    {
      name: 'render-landing-page',
      async transformIndexHtml(html, { server }) {
        // In development, use Vite's current modules so section edits appear on reload.
        const Page = server
          ? (await server.ssrLoadModule('/src/landing-page.tsx')).LandingPage
          : LandingPage
        return html.replace('<!-- landing-page -->', renderToString(createElement(Page)))
      },
    },
  ],
})
