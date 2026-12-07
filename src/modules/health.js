export default function register({ route }) {
  route('GET', '/api/health', () => ({ ok: true }));
}
