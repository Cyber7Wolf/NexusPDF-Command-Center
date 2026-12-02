import type { WorkspaceId } from '../types';

export interface RecentWorkspaceItem {
  id: string;
  workspaceId: WorkspaceId;
  title: string;
  subtitle: string;
  fileSizeBytes?: number;
  updatedAt: number;
}

const RECENT_STORAGE_KEY = 'nexuspdf_recent_workspace_v1';
const MAX_RECENT_ITEMS = 8;

export function getRecentWorkspaceItems(): RecentWorkspaceItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentWorkspaceItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.workspaceId === 'string' &&
        typeof item.title === 'string' &&
        typeof item.updatedAt === 'number'
    );
  } catch {
    return [];
  }
}

export function recordRecentWorkspaceItem(
  entry: Omit<RecentWorkspaceItem, 'id' | 'updatedAt'>
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getRecentWorkspaceItems();
    const id = `${entry.workspaceId}:${entry.title}`;
    const filtered = existing.filter((item) => item.id !== id);
    const next: RecentWorkspaceItem[] = [
      {
        ...entry,
        id,
        updatedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, MAX_RECENT_ITEMS);
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}
