export async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { message?: string } | null
  return body?.message || fallback
}

export function requestErrorMessage(requestError: unknown, fallback: string) {
  if (requestError instanceof TypeError) {
    return 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.'
  }
  return requestError instanceof Error ? requestError.message : fallback
}
