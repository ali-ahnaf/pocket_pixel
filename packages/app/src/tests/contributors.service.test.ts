import { AppError } from '../errors/app-error';
import { ContributorsService } from '../services/contributors.service';

const mockFetch = (response: Partial<Response>): jest.Mock => {
  const fn = jest.fn().mockResolvedValue(response);
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
};

const entry = (login: string, contributions: number, type = 'User') => ({ id: contributions, login, type, contributions, avatar_url: `https://avatars.example/${login}` });

describe('ContributorsService', () => {
  const service = new ContributorsService();

  it('maps to DTOs, drops bots, sorts by contributions', async () => {
    mockFetch({ ok: true, json: async () => [entry('low', 2), entry('dependabot[bot]', 50, 'Bot'), entry('top', 9), entry('ghost[bot]', 40)] });

    const result = await service.list();

    expect(result).toEqual([
      { id: 9, login: 'top', contributions: 9, avatarUrl: 'https://avatars.example/top' },
      { id: 2, login: 'low', contributions: 2, avatarUrl: 'https://avatars.example/low' },
    ]);
  });

  it('throws AppError when GitHub responds with an error status', async () => {
    mockFetch({ ok: false, status: 403 });

    await expect(service.list()).rejects.toBeInstanceOf(AppError);
  });
});
