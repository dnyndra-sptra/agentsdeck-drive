import { Header } from './Header';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { ContentArea } from './ContentArea';
import { PreviewModal } from './PreviewModal';
import { PropertiesDialog } from './PropertiesDialog';
import { SettingsDialog } from './SettingsDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { UploadTray } from './UploadTray';
import { Toaster } from './Toaster';
import { useFolderQuery, useSearchQuery } from '../lib/queries';
import { useNav } from '../stores/nav';
import { useDebounced } from '../hooks';

export function AppShell() {
  const folderId = useNav((s) => s.folderId);
  const view = useNav((s) => s.view);
  const search = useNav((s) => s.search);
  const debounced = useDebounced(search, 180);
  const folderQ = useFolderQuery(folderId, view === 'folder');
  const searchQ = useSearchQuery(debounced, view === 'folder');
  const isSearch = view === 'folder' && !!search.trim();
  const previewItems = isSearch ? searchQ.data?.items ?? [] : view === 'trash' ? [] : folderQ.data?.items ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-clip bg-canvas text-ink">
      <Header />
      <Toolbar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          <ContentArea />
        </main>
      </div>
      <PreviewModal items={previewItems} />
      <PropertiesDialog />
      <SettingsDialog />
      <ConfirmDialog />
      <UploadTray />
      <Toaster />
    </div>
  );
}
