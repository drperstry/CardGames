import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { HOME_PAGE, SITE_URL } from '../seo/site';

/**
 * Root HTML for every statically rendered web page (runs at build time in Node only).
 * Per-page title/description/Open Graph tags come from each route's `generateMetadata()`.
 */
export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Majlis Cards',
    alternateName: 'مجلس الورق',
    description: HOME_PAGE.description,
    applicationCategory: 'GameApplication',
    genre: 'Card game',
    operatingSystem: 'Web, iOS, Android',
    inLanguage: ['en', 'ar'],
    isAccessibleForFree: true,
    ...(SITE_URL ? { url: `${SITE_URL}/`, image: `${SITE_URL}/og-image.png` } : {}),
  };
  return (
    <html lang="en" dir="ltr" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0B3D2E" />
        <meta name="color-scheme" content="dark" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <ScrollViewStyleReset />
        {/* Dark page background from the first paint (no white flash before the app's styles load). */}
        <style dangerouslySetInnerHTML={{ __html: 'html,body{background-color:#0B3D2E;}' }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        <noscript>Majlis Cards needs JavaScript to deal the cards. مجلس الورق يحتاج JavaScript لتوزيع الورق.</noscript>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
