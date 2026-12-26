import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FormMessage } from '../../../components/accounts/form';
import { RequestSent } from '../../../components/accounts/role-fields';
import { GoogleConfirm, GoogleFinish } from '../../../components/accounts/google-steps';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { buttonVariants } from '../../../components/ui/button';
import { accountCopy } from '../../../lib/accounts/copy';
import { googleState } from '../../../lib/accounts/google';
import { readPending } from '../../../lib/accounts/google-cookies';
import { signInHref } from '../../../lib/accounts/roles';
import { isShellLanguage, type ShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/google');

async function step(lang: ShellLanguage, asked: unknown) {
  const copy = accountCopy[lang];
  const problem = { waiting: copy.waiting, failed: copy.googleFailed, other: copy.googleOther };
  const stopped = (message: string) => ({ title: copy.signInTitle, body: <div className="space-y-4">
    <FormMessage>{message}</FormMessage>
    <Link href={signInHref(lang)} prefetch={false} className={buttonVariants({ className: 'text-body' })}>{copy.backToSignIn}</Link>
  </div> });
  if (asked === 'waiting' || asked === 'failed' || asked === 'other') return stopped(problem[asked]);

  if (asked === 'requested') return { title: copy.finishTitle, body: <RequestSent lang={lang} text={copy.requestedGoogle} /> };

  const pending = await readPending();
  if (!pending) redirect(signInHref(lang));
  const state = await googleState(pending.access_token).catch(() => 'unavailable' as const);
  if (state === 'unavailable') return stopped(copy.unavailable);
  if (state === 'waiting') return stopped(copy.waiting);
  if (state === 'new') return { title: copy.finishTitle, body: <GoogleFinish lang={lang} name={pending.name} /> };
  if (state === 'confirm') return { title: copy.confirmTitle, body: <GoogleConfirm lang={lang} email={pending.email} /> };
  redirect(signInHref(lang));
}

// Where a Google sign-in stops while something is left to ask. The person has no session of the website yet.
export default async function GooglePage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ step?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const { title, body } = await step(lang, (await searchParams)?.step);
  return <ShellFrame lang={lang} screen="profile" alternateHref={(lang === 'en' ? '/ar' : '') + '/google'}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={title} />
      {body}
    </div>
  </ShellFrame>;
}
