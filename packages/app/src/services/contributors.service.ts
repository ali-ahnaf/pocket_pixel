import type { ContributorDto } from '@expense-tracker/shared';
import { AppError } from '../errors/app-error';

const CONTRIBUTORS_URL = 'https://api.github.com/repos/ali-ahnaf/pocket_pixel/contributors?per_page=100';

interface GithubContributor {
  readonly id: number;
  readonly login: string;
  readonly type: string;
  readonly contributions: number;
  readonly avatar_url: string;
}

/** Reads the public GitHub contributors list. No token, so GitHub allows 60 requests per hour per IP. */
export class ContributorsService {
  // ponytail: first 100 contributors only (one page), already sorted by commits. Follow the Link header if the repo ever passes 100.
  async list(): Promise<ContributorDto[]> {
    const response = await fetch(CONTRIBUTORS_URL, { headers: { Accept: 'application/vnd.github+json' } });

    if (!response.ok) {
      throw new AppError(`Could not load contributors (GitHub status ${response.status})`, 502);
    }

    const data: GithubContributor[] = await response.json();

    // Same filter as .github/workflows/contributors.yml: people only, no bots.
    return data
      .filter((c) => c.type === 'User' && !c.login.endsWith('[bot]'))
      .map((c) => ({ id: c.id, login: c.login, contributions: c.contributions, avatarUrl: c.avatar_url }))
      .sort((a, b) => b.contributions - a.contributions);
  }
}
