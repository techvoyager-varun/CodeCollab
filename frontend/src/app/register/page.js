import { Suspense } from 'react';
import AuthForm from '@/components/layout/AuthForm';

export default function RegisterPage() {
  return <Suspense><AuthForm signUp /></Suspense>;
}
