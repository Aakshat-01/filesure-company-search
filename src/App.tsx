import { COMPANIES } from './data';

export default function App() {
  return (
    <main style={{ maxWidth: '48rem', margin: '3rem auto', padding: '0 1.5rem' }}>
      <h1>FileSure Company Search</h1>
      <p>Search engine ready ({COMPANIES.length} companies loaded). UI ships in Phase B.</p>
    </main>
  );
}
