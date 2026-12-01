import Head from 'expo-router/head';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { applySavedLang } from '../i18n';
import type { PageInfo } from './site';

/**
 * Every screen renders this. Web only: updates the tab title and description after in-app navigation. The pre-rendered HTML
 * already carries the full tags from each route's `generateMetadata()`.
 */
export function PageHead({ page }: { page: PageInfo }) {
  // Pages hydrate in English (as pre-rendered); switch to the saved language once this screen —
  // a lazily loaded route chunk — has hydrated, or React would see a text mismatch.
  useEffect(() => {
    applySavedLang();
  }, []);
  if (Platform.OS !== 'web') return null;
  return (
    <Head>
      <title>{page.title}</title>
      <meta name="description" content={page.description} />
    </Head>
  );
}
