import { describe, expect, test } from '@jest/globals';
import { safePagination } from '../src/shared/utils/pagination';

describe('safePagination', () => {
  test('uses defaults for missing or invalid values', () => {
    expect(safePagination(undefined, undefined)).toEqual({ page: 1, limit: 10 });
    expect(safePagination('-2', '0')).toEqual({ page: 1, limit: 10 });
  });

  test('caps oversized list requests', () => {
    expect(safePagination('3', '999999')).toEqual({ page: 3, limit: 100 });
    expect(safePagination('2', '70', 20, 50)).toEqual({ page: 2, limit: 50 });
  });
});
