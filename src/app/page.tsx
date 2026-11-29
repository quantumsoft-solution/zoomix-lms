import { redirect } from 'next/navigation';

// Root (also the basePath root, e.g. /zoomix-lms) → default locale. redirect() applies basePath itself.
export default function Root() {
  redirect('/ar');
}
