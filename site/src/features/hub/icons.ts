import { siApachespark, siDatabricks, siGithubactions, siTerraform } from 'simple-icons';
import type { ToolIcon } from '@/ui';

/** Tool logos by the slug used in course/hub/notes/architecture.yaml. Delta Lake has no Simple Icons mark, so it falls back to a monogram. */
const ICONS: Record<string, ToolIcon> = {
  apachespark: siApachespark,
  databricks: siDatabricks,
  githubactions: siGithubactions,
  terraform: siTerraform,
};

export function iconFor(slug: string | null | undefined): ToolIcon | undefined {
  return slug ? ICONS[slug] : undefined;
}
