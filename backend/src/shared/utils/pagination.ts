export function safePagination(pageValue: unknown, limitValue: unknown, defaultLimit = 10, maxLimit = 100) {
  const parsedPage = Number.parseInt(String(pageValue ?? ''), 10);
  const parsedLimit = Number.parseInt(String(limitValue ?? ''), 10);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const requestedLimit = Number.isSafeInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : defaultLimit;
  return { page, limit: Math.min(requestedLimit, maxLimit) };
}
