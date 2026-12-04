import { Suspense } from 'react';
import Studio from './Studio';

export const metadata = { title: 'Studio · INDUS' };

export default function StudioPage() {
  return (
    <Suspense>
      <Studio />
    </Suspense>
  );
}
