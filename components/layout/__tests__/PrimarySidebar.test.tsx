import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PrimarySidebar } from '../PrimarySidebar';

vi.mock('@/lib/navigation', () => ({
  filterNavSections: (sections: unknown[]) => sections,
}));

const sections = [
  { id: 'workspace', label: 'Workspace', items: [{ id: 'overview', label: 'Overview', href: '/app' }] },
  { id: 'work', label: 'Work', items: [{ id: 'projects', label: 'Projects', href: '/app/projects' }] },
  { id: 'ai', label: 'AI', items: [{ id: 'ai-assistant', label: 'AI Assistant', href: '/app/ai' }] },
  { id: 'account', label: 'Account', items: [{ id: 'settings', label: 'Settings', href: '/app/settings' }] },
];

describe('PrimarySidebar', () => {
  it('renders SparklesIcon for AI nav entry and keeps other section icons', () => {
    const { container } = render(
      <PrimarySidebar
        sidebarId="test-sidebar"
        sections={sections as unknown as Parameters<typeof PrimarySidebar>[0]['sections']}
        workspaceKind="individual"
        activeCategoryId={null}
        onSelectCategory={() => {}}
        mobileOpen={false}
        onMobileClose={() => {}}
        collapsed={false}
        onToggleCollapsed={() => {}}
        openCategoryId={null}
      />,
    );

    expect(screen.getByRole('button', { name: 'AI' })).toBeInTheDocument();
    // SparklesIcon has two paths; the large star path is distinctive.
    expect(container.querySelector('path[d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"]')).toBeInTheDocument();
    // Other sections still render (workspace Building2Icon path present).
    expect(container.querySelector('path[d="M14 2v6l-2-3-2 3V2h6z"]')).toBeInTheDocument();
  });
});
