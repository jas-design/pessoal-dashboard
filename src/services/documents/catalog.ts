import supabase from '../../lib/supabase/browser';
import { periodKey, readLabiaDreContext } from '../financial/period-selection';

const METADATA_PAGE_SIZE = 1000;

const documentColumns = [
  'id', 'file_name', 'mime_type', 'file_size', 'source', 'category',
  'subcategory', 'processing_status', 'storage_bucket', 'storage_path',
  'google_web_url', 'source_path', 'source_web_url', 'source_created_at',
  'source_updated_at', 'source_modified_at', 'created_at', 'updated_at',
  'company_id', 'department', 'period_year', 'period_month', 'provider',
  'metadata', 'parent_folder_id', 'external_drive_id', 'is_deleted',
].join(',');

const documentFilterColumns = [
  'file_name', 'mime_type', 'source', 'provider', 'company_id', 'department',
  'period_year', 'period_month', 'processing_status', 'metadata',
].join(',');

export interface DocumentCatalogItem {
  id: string;
  file_name: string;
  mime_type: string | null;
  file_size: number | null;
  source: 'supabase' | 'google_drive' | 'onedrive' | string;
  category: string | null;
  subcategory: string | null;
  processing_status: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  google_web_url: string | null;
  source_path: string | null;
  source_web_url: string | null;
  source_created_at: string | null;
  source_updated_at: string | null;
  source_modified_at: string | null;
  created_at: string;
  updated_at: string;
  company_id: string | null;
  department: string | null;
  period_year: number | null;
  period_month: number | null;
  provider: string | null;
  metadata: Record<string, unknown> | null;
  parent_folder_id: string | null;
  external_drive_id: string | null;
  is_deleted: boolean;
}

export interface OneDriveFolder {
  external_folder_id: string;
  external_parent_id: string | null;
  external_drive_id: string;
  folder_name: string;
}

export interface DocumentFilterItem {
  file_name: string;
  mime_type: string | null;
  source: string;
  provider: string | null;
  company_id: string | null;
  department: string | null;
  period_year: number | null;
  period_month: number | null;
  processing_status: string | null;
  metadata: Record<string, unknown> | null;
}

export type DocumentSourceFilter = 'all' | 'onedrive' | 'uploads';

export interface DocumentPageFilters {
  page?: number;
  pageSize?: number;
  source?: DocumentSourceFilter;
  search?: string;
  searchContent?: boolean;
  priorityTextsOnly?: boolean;
  companyId?: string;
  department?: string;
  automationCategory?: string;
  year?: string;
  month?: string;
  fileType?: string;
  processingStatus?: string;
  externalFolderId?: string;
  externalDriveId?: string;
}

export interface DocumentPage {
  items: DocumentCatalogItem[];
  total: number;
  page: number;
  pageSize: number;
}

export function getCatalogPeriod(item: Pick<DocumentCatalogItem, "period_year" | "period_month" | "metadata">) {
  const labels = item.metadata?.automation_mvp as { year?: unknown; month?: unknown } | undefined;
  const year = item.period_year ?? labels?.year;
  return periodKey(year, item.period_month ?? labels?.month) || periodKey(year);
}

export async function getDocumentPeriods(companyId: string) {
  const periods = new Set<string>();
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from("documents")
      .select("period_year, period_month, classified_year:metadata->automation_mvp->>year, classified_month:metadata->automation_mvp->>month")
      .eq("company_id", companyId).eq("provider", "onedrive").eq("is_deleted", false)
      .order("id").range(from, from + pageSize - 1);
    if (error) throw error;
    for (const row of data) {
      const year = row.period_year ?? row.classified_year;
      const annual = periodKey(year);
      if (annual) periods.add(annual);
      const month = periodKey(year, row.period_month ?? row.classified_month);
      if (month && month !== annual) periods.add(month);
    }
    if (data.length < pageSize) return [...periods];
  }
}

export interface DocumentFilters {
  source?: 'supabase' | 'google_drive';
  category?: string;
  processingStatus?: string;
  search?: string;
}

function escapePostgrestSearch(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[%_]/g, (character) => `\\${character}`);
}

function isKnownFileType(fileType?: string) {
  return ['PDF', 'Excel', 'Word', 'ZIP', 'Outro'].includes(fileType ?? '');
}

export async function getDocumentsPage(
  filters: DocumentPageFilters = {}
): Promise<DocumentPage> {
  const page = Math.max(1, Math.trunc(filters.page ?? 1));
  const pageSize = Math.min(
    100,
    Math.max(1, Math.trunc(filters.pageSize ?? 50))
  );
  const from = (page - 1) * pageSize;

  let query = supabase
    .from('documents')
    .select(documentColumns, { count: 'exact' })
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + pageSize - 1);

  if (filters.source === 'onedrive') {
    query = query.or('source.eq.onedrive,provider.eq.onedrive');
  } else if (filters.source === 'uploads') {
    query = query.eq('source', 'supabase');
  }

  if (filters.externalFolderId && filters.externalDriveId) {
    query = query
      .eq('parent_folder_id', filters.externalFolderId)
      .eq('external_drive_id', filters.externalDriveId);
  }

  if (filters.search?.trim()) {
    const term = filters.search.trim().slice(0, 120);
    if (filters.searchContent) {
      if (term.length < 3) return { items: [], total: 0, page, pageSize };
      const literal = term.replace(/[\\%_*]/g, (character) => `\\${character}`);
      query = query.ilike('extracted_text', `%${literal}%`);
    } else {
      const pattern = `%${escapePostgrestSearch(term)}%`;
      query = query.or(
        `file_name.ilike."${pattern}",source_path.ilike."${pattern}",department.ilike."${pattern}"`
      );
    }
  }

  if (filters.companyId) query = query.eq('company_id', filters.companyId);
  if (filters.priorityTextsOnly) {
    query = query.in('metadata->automation_mvp->>priority', ['P1', 'P2'])
      .not('extracted_text', 'is', null).neq('extracted_text', '');
  }
  if (filters.department) query = query.eq('department', filters.department);
  if (filters.automationCategory) {
    query = query.eq('metadata->automation_mvp->>category', filters.automationCategory);
  }
  if (filters.year && /^\d{4}$/.test(filters.year)) {
    query = query.or(`period_year.eq.${filters.year},and(period_year.is.null,metadata->automation_mvp->>year.eq.${filters.year})`);
  }
  if (filters.month && /^(?:[1-9]|1[0-2])$/.test(filters.month)) {
    const month = filters.month.padStart(2, "0");
    const classified = month === filters.month ? month : `${filters.month},${month}`;
    query = query.or(`period_month.eq.${filters.month},and(period_month.is.null,metadata->automation_mvp->>month.in.(${classified}))`);
  }
  if (filters.processingStatus) {
    query = query.eq('processing_status', filters.processingStatus);
  }

  if (filters.fileType === 'PDF') {
    query = query.or('mime_type.ilike.%pdf%,file_name.ilike.%.pdf');
  }

  if (filters.fileType === 'Excel') {
    query = query.or(
      'mime_type.ilike.%spreadsheet%,mime_type.ilike.%excel%,mime_type.ilike.%csv%,file_name.ilike.%.xls,file_name.ilike.%.xlsx,file_name.ilike.%.csv'
    );
  }

  if (filters.fileType === 'Word') {
    query = query.or(
      'mime_type.ilike.%word%,file_name.ilike.%.doc,file_name.ilike.%.docx'
    );
  }

  if (filters.fileType === 'ZIP') {
    query = query.or('mime_type.ilike.%zip%,file_name.ilike.%.zip');
  }

  if (filters.fileType === 'Outro') {
    query = query
      .not('file_name', 'ilike', '%.pdf')
      .not('file_name', 'ilike', '%.xls')
      .not('file_name', 'ilike', '%.xlsx')
      .not('file_name', 'ilike', '%.csv')
      .not('file_name', 'ilike', '%.doc')
      .not('file_name', 'ilike', '%.docx')
      .not('file_name', 'ilike', '%.zip');
  }

  if (filters.fileType && !isKnownFileType(filters.fileType)) {
    throw new Error('Tipo de arquivo inválido.');
  }

  const { data, error, count } = await query;

  if (error) {
    throw new Error(`Erro ao buscar documentos: ${error.message}`);
  }

  return {
    items: (data ?? []) as unknown as DocumentCatalogItem[],
    total: count ?? 0,
    page,
    pageSize,
  };
}

export async function getDocumentText(item: DocumentCatalogItem) {
  const { data, error } = await supabase
    .rpc('document_text_preview', {
      p_id: item.id, p_company_id: item.company_id, p_source: item.source,
    })
    .maybeSingle<{ excerpt: string | null; truncated: boolean | null }>();
  if (error) throw new Error('Não foi possível carregar o texto extraído.');
  return { text: data?.excerpt ?? '', truncated: data?.truncated === true };
}

export async function getLabiaDres(companyId: string) {
  const pageSize = 20;
  const reports = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = await getDocumentsPage({
      companyId, page, pageSize, source: "onedrive", priorityTextsOnly: true,
      search: "Demonstração do resultado", searchContent: true,
    });
    reports.push(...await Promise.all(items.map(async item => {
      const preview = await getDocumentText(item).catch(() => null);
      return { item, preview, context: preview && readLabiaDreContext(preview.text) };
    })));
    if (page * pageSize >= total || items.length < pageSize) return reports;
  }
}

export async function getOneDriveFolders(): Promise<OneDriveFolder[]> {
  const folders: OneDriveFolder[] = [];
  let from = 0;
  let total: number | null = null;

  while (total === null || from < total) {
    const { data, error, count } = await supabase
      .from('onedrive_folders')
      .select(
        'external_folder_id, external_parent_id, external_drive_id, folder_name',
        { count: 'exact' }
      )
      .range(from, from + METADATA_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Erro ao buscar pastas do OneDrive: ${error.message}`);
    }

    const page = (data ?? []) as OneDriveFolder[];
    folders.push(...page);
    total = count ?? folders.length;

    if (page.length === 0) break;
    from += page.length;
  }

  return folders;
}

export async function getDocumentFilterItems(): Promise<DocumentFilterItem[]> {
  const items: DocumentFilterItem[] = [];
  let from = 0;
  let total: number | null = null;

  while (total === null || from < total) {
    const { data, error, count } = await supabase
      .from('documents')
      .select(documentFilterColumns, { count: 'exact' })
      .eq('is_deleted', false)
      .range(from, from + METADATA_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Erro ao preparar filtros de documentos: ${error.message}`);
    }

    const page = (data ?? []) as unknown as DocumentFilterItem[];
    items.push(...page);
    total = count ?? items.length;

    if (page.length === 0) break;
    from += page.length;
  }

  return items;
}

// Kept for the legacy DocumentsList component while the main page uses getDocumentsPage.
export async function getDocuments(
  filters: DocumentFilters = {}
): Promise<DocumentCatalogItem[]> {
  const items: DocumentCatalogItem[] = [];
  let from = 0;
  let total: number | null = null;

  while (total === null || from < total) {
    let query = supabase
      .from('documents')
      .select(documentColumns, { count: 'exact' })
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .range(from, from + METADATA_PAGE_SIZE - 1);

    if (filters.source) query = query.eq('source', filters.source);
    if (filters.category) query = query.eq('category', filters.category);
    if (filters.processingStatus) {
      query = query.eq('processing_status', filters.processingStatus);
    }
    if (filters.search?.trim()) {
      query = query.ilike('file_name', `%${filters.search.trim()}%`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw new Error(`Erro ao buscar documentos: ${error.message}`);
    }

    const page = (data ?? []) as unknown as DocumentCatalogItem[];
    items.push(...page);
    total = count ?? items.length;

    if (page.length === 0) break;
    from += page.length;
  }

  return items;
}

export async function createDocumentDownloadUrl(
  bucket: string,
  storagePath: string
) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, 60);

  if (error) {
    throw new Error(`Não foi possível preparar o download: ${error.message}`);
  }

  return data.signedUrl;
}
