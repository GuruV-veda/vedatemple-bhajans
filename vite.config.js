import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      // New-song notifications: shows them and opens the song when tapped.
      workbox: { importScripts: ['/push-sw.js'] },
      manifest: {
        id: '/',
        name: 'Aalayam Bhajans',
        short_name: 'Bhajans',
        description: 'Bhajan lyrics in six scripts, written as they are sung.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // A song link (/?song=Ayyappa_015) opens in the installed app, reusing its window if it is open.
        handle_links: 'preferred',
        // Lets the page ask Chrome whether this app is already installed (Open in app button).
        related_applications: [{ platform: 'webapp', url: '/manifest.webmanifest' }],
        launch_handler: { client_mode: ['navigate-existing', 'auto'] },
        background_color: '#fff7ed',
        theme_color: '#ea580c',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ]
})
