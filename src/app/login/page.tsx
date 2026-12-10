import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import LoginForm from './form';

export const metadata = { title: 'Sign in' };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentUser()) redirect('/');
  const { next } = await searchParams;
  return (
    <main className="signin">
      <div className="signin-card">
        <img src="/hive-logo.svg" alt="HIVE" height={22} />
        <h1 style={{ marginTop: 22 }}>Sign in to HIVE ERP</h1>
        <p className="mute" style={{ marginBottom: 18 }}>Use the username and password your administrator gave you.</p>
        <LoginForm next={next ?? '/'} />
      </div>
    </main>
  );
}
