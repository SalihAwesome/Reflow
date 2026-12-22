import { notFound } from 'next/navigation';

// The proxy sends every address without a page here, so the not-found screen keeps the language and the font.
export default function MissingPage() {
  notFound();
}
