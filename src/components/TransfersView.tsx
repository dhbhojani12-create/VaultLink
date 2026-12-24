import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Lock,
  Search,
  Send,
  StickyNote,
  Trash2,
  Upload,
  X,
  Film,
  Music,
  Archive,
} from 'lucide-react';
import type {
  ActiveTransferTask,
  TransferFilter,
  VaultTransferItem,
} from '../types';
import { formatBytes, formatRelativeTime, getPlatformLabel } from '../lib/device';
import { PlatformIcon } from './PlatformIcon';
import { MAX_FILE_SIZE_BYTES } from '../lib/crypto';

interface DecryptedPreviewState {
  item: VaultTransferItem;
  kind: 'image' | 'text' | 'binary';
  blobUrl?: string;
  textContent?: string;
}

interface TransfersViewProps {
  items: VaultTransferItem[];
  activeTasks: ActiveTransferTask[];
  isLoading: boolean;
  onUploadFiles: (files: File[]) => void;
  onSendNote: (title: string, text: string) => Promise<void>;
  onDownloadItem: (item: VaultTransferItem) => void;
  onPreviewItem: (item: VaultTransferItem) => Promise<DecryptedPreviewState | null>;
  onRequestDeleteItems: (items: VaultTransferItem[]) => void;
  onCancelTask: (taskId: string) => void;
  onCopyNoteText: (item: VaultTransferItem) => Promise<boolean>;
  currentDeviceId: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

function getFileIcon(item: VaultTransferItem) {
  if (item.kind === 'note') return StickyNote;
  const mt = item.mimeType.toLowerCase();
  if (mt.startsWith('image/')) return ImageIcon;
  if (mt.startsWith('video/')) return Film;
  if (mt.startsWith('audio/')) return Music;
  if (mt.includes('pdf') || mt.startsWith('text/')) return FileText;
  if (mt.includes('zip') || mt.includes('tar') || mt.includes('gzip') || mt.includes('rar') || mt.includes('7z')) return Archive;
  return FileIcon;
}

function stageLabel(stage: ActiveTransferTask['stage']): string {
  switch (stage) {
    case 'encrypting':
      return 'Encrypting…';
    case 'uploading':
      return 'Uploading…';
    case 'downloading':
      return 'Downloading…';
    case 'decrypting':
      return 'Decrypting…';
    case 'verifying':
      return 'Verifying SHA-256…';
    case 'done':
      return 'Complete';
    case 'cancelled':
      return 'Cancelled';
    case 'error':
      return 'Failed';
  }
}

export const TransfersView: React.FC<TransfersViewProps> = ({
  items,
  activeTasks,
  isLoading,
  onUploadFiles,
  onSendNote,
  onDownloadItem,
  onPreviewItem,
  onRequestDeleteItems,
  onCancelTask,
  onCopyNoteText,
  currentDeviceId,
  fileInputRef,
}) => {
  const [filter, setFilter] = useState<TransferFilter>('all');
  const [query, setQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [showNoteComposer, setShowNoteComposer] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [sendingNote, setSendingNote] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<DecryptedPreviewState | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  const dragDepthRef = useRef(0);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'files' && item.kind !== 'file') return false;
      if (filter === 'notes' && item.kind !== 'note') return false;
      if (filter === 'android' && item.senderPlatform !== 'android') return false;
      if (filter === 'windows' && item.senderPlatform !== 'windows') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.senderDeviceName.toLowerCase().includes(q) ||
        (item.notePreview ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, filter, query]);

  const validateAndDispatchFiles = (fileList: FileList | File[]) => {
    setDropError(null);
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    const oversized = arr.filter((f) => f.size > MAX_FILE_SIZE_BYTES);
    if (oversized.length > 0) {
      setDropError(
        `${oversized[0].name} exceeds the 150 MB in-browser encryption limit.`
      );
    }
    const valid = arr.filter((f) => f.size <= MAX_FILE_SIZE_BYTES);
    if (valid.length > 0) {
      onUploadFiles(valid);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current++;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current--;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      validateAndDispatchFiles(e.dataTransfer.files);
    }
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setSendingNote(true);
    try {
      await onSendNote(noteTitle.trim() || 'Clipboard Note', noteBody);
      setNoteTitle('');
      setNoteBody('');
      setShowNoteComposer(false);
    } finally {
      setSendingNote(false);
    }
  };

  const handleCopy = async (item: VaultTransferItem) => {
    const ok = await onCopyNoteText(item);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    }
  };

  const handleOpenPreview = async (item: VaultTransferItem) => {
    setPreviewLoadingId(item.id);
    try {
      const result = await onPreviewItem(item);
      if (result) {
        setPreview(result);
      }
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const closePreview = () => {
    if (preview?.blobUrl) {
      URL.revokeObjectURL(preview.blobUrl);
    }
    setPreview(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds]
  );

  const tabs: Array<{ id: TransferFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'files', label: 'Files' },
    { id: 'notes', label: 'Notes' },
    { id: 'android', label: 'Android' },
    { id: 'windows', label: 'Windows' },
  ];

  const totalBytes = useMemo(() => items.reduce((sum, i) => sum + i.size, 0), [items]);

  return (
    <div className="space-y-6">
      {/* Hidden multi-file picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            validateAndDispatchFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Upload Dropzone & Quick Note Toggle */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed transition-colors ${
          isDragging
            ? 'border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
            : 'border-[#CBD2DC] bg-white dark:border-[#30363D] dark:bg-[#161B22]'
        } p-6`}
      >
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isDragging ? 'Release to encrypt and send' : 'Send encrypted files or notes'}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                Drop files here or pick from your device. Everything is encrypted with AES-256-GCM before uploading (max 150 MB per file).
              </p>
            </div>
          </div>

          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap sm:flex-initial"
            >
              <Upload className="h-4 w-4" />
              Select files
            </button>
            <button
              type="button"
              onClick={() => setShowNoteComposer((v) => !v)}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#E4E7EC] bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800 sm:flex-initial"
            >
              <StickyNote className="h-4 w-4" />
              Send note
            </button>
          </div>
        </div>

        {dropError && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{dropError}</p>
        )}

        {showNoteComposer && (
          <form onSubmit={handleSubmitNote} className="mt-5 border-t border-[#E4E7EC] pt-5 dark:border-[#30363D]">
            <div className="space-y-3">
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Optional label (e.g., Wi-Fi link, meeting note)"
                maxLength={80}
                className="w-full rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white dark:focus:border-blue-500"
              />
              <textarea
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                rows={3}
                placeholder="Paste a link, code snippet, or note to encrypt and send to your other device…"
                className="w-full resize-y rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white dark:focus:border-blue-500"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNoteComposer(false)}
                  className="min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingNote || !noteBody.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingNote ? 'Encrypting…' : 'Encrypt & send note'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Active Transfer Queue */}
      {activeTasks.length > 0 && (
        <section className="rounded-xl border border-[#E4E7EC] bg-white p-4 dark:border-[#30363D] dark:bg-[#161B22]">
          <h3 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-300">
            Active transfers
          </h3>
          <div className="mt-3 divide-y divide-[#E4E7EC] dark:divide-[#30363D]">
            {activeTasks.map((task) => (
              <div key={task.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {task.name}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {stageLabel(task.stage)}
                      {task.stage === 'uploading' || task.stage === 'downloading'
                        ? ` ${task.progress}%`
                        : ''}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-150 ${
                        task.stage === 'error'
                          ? 'bg-red-600'
                          : task.stage === 'done'
                            ? 'bg-green-600'
                            : 'bg-blue-600'
                      }`}
                      style={{ width: `${Math.max(4, task.progress)}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{formatBytes(task.size)}</span>
                    {task.error ? (
                      <span className="text-red-600 dark:text-red-400">{task.error}</span>
                    ) : task.speedBytesPerSec && task.speedBytesPerSec > 0 ? (
                      <span className="font-mono tabular-nums">
                        {formatBytes(task.speedBytesPerSec)}/s
                      </span>
                    ) : null}
                  </div>
                </div>
                {(task.stage === 'uploading' || task.stage === 'downloading') && (
                  <button
                    type="button"
                    onClick={() => onCancelTask(task.id)}
                    aria-label={`Cancel ${task.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filters, search & bulk actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-[#EBEEF2] p-1 dark:bg-[#161B22]">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242C38] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onRequestDeleteItems(selectedItems);
                setSelectedIds(new Set());
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete ({selectedItems.length})
            </button>
          )}
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search transfers…"
              className="w-full rounded-lg border border-[#E4E7EC] bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-[#30363D] dark:bg-[#161B22] dark:text-white dark:focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Transfer history table / list */}
      <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
        <div className="flex items-center justify-between border-b border-[#E4E7EC] px-4 py-3 text-xs text-slate-500 dark:border-[#30363D] dark:text-slate-400">
          <span>
            {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}
            <span aria-hidden="true" className="mx-2">·</span>
            <span className="font-mono tabular-nums">{formatBytes(totalBytes)}</span> total encrypted
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
            <Lock className="h-3 w-3" />
            Zero-knowledge Drive index
          </span>
        </div>

        {isLoading ? (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#30363D]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-4">
                <div className="h-9 w-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-48 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F6F7F9] text-slate-400 dark:bg-[#0D1117]">
              <Lock className="h-6 w-6" />
            </div>
            <h3 className="font-display mt-4 text-sm font-semibold text-slate-900 dark:text-white">
              {items.length === 0 ? 'No encrypted transfers yet' : 'No matching transfers'}
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {items.length === 0
                ? 'Upload a file or send a note from this device. It will appear automatically on your paired Android or Windows device.'
                : 'Try adjusting your search or filter selection.'}
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Send first file
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#30363D]">
            {filteredItems.map((item) => {
              const Icon = getFileIcon(item);
              const isFromThisDevice = item.senderDeviceId === currentDeviceId;
              const isSelected = selectedIds.has(item.id);
              const canPreview =
                item.kind === 'note' ||
                (item.mimeType.startsWith('image/') && item.mimeType !== 'image/svg+xml') ||
                item.mimeType.startsWith('text/');

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-[#F8F9FB] sm:flex-row sm:items-center sm:justify-between dark:hover:bg-[#1c232d]"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select ${item.name}`}
                      className="mt-2 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 sm:mt-0"
                    />
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F1F3F6] text-slate-600 dark:bg-[#0D1117] dark:text-slate-300">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">{formatBytes(item.size)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <PlatformIcon platform={item.senderPlatform} className="h-3 w-3" />
                          {isFromThisDevice ? `${item.senderDeviceName} (This device)` : item.senderDeviceName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getPlatformLabel(item.senderPlatform)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(item.uploadedAt)}</span>
                      </div>
                      {item.kind === 'note' && item.notePreview && (
                        <p className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {item.notePreview}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-1.5 pl-7 sm:pl-0">
                    {item.kind === 'note' && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-green-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    )}

                    {canPreview && (
                      <button
                        type="button"
                        onClick={() => void handleOpenPreview(item)}
                        disabled={previewLoadingId === item.id}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {previewLoadingId === item.id ? 'Decrypting…' : 'View'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDownloadItem(item)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>

                    <button
                      type="button"
                      onClick={() => onRequestDeleteItems([item])}
                      aria-label={`Delete ${item.name}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Safe Decrypted Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={closePreview}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E4E7EC] bg-white shadow-2xl dark:border-[#30363D] dark:bg-[#161B22]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#E4E7EC] px-5 py-4 dark:border-[#30363D]">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {preview.item.name}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {formatBytes(preview.item.size)} · SHA-256 verified
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Close preview"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#F6F7F9] p-5 dark:bg-[#0D1117]">
              {preview.kind === 'image' && preview.blobUrl ? (
                <img
                  src={preview.blobUrl}
                  alt={preview.item.name}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[60vh] rounded-lg object-contain"
                />
              ) : preview.kind === 'text' ? (
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-[#E4E7EC] bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-[#30363D] dark:bg-[#161B22] dark:text-slate-200">
                  {preview.textContent ?? ''}
                </pre>
              ) : (
                <p className="py-12 text-center text-sm text-slate-500">
                  Preview unavailable for this file type. Use Download to save it locally.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E4E7EC] px-5 py-3.5 dark:border-[#30363D]">
              {preview.kind === 'text' && preview.textContent && (
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(preview.textContent ?? '')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy text
                </button>
              )}
              <button
                type="button"
                onClick={() => onDownloadItem(preview.item)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
