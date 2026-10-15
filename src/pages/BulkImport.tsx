import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  UploadCloud,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowRight,
  Info,
  RefreshCw,
  Trash2,
  FileText,
  Layers,
  HelpCircle,
  Scroll,
  BookOpen,
  Sparkles,
  Sun,
  Flower2,
  Compass,
  BookMarked,
  CircleDot,
  Landmark,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { parseCSV } from '../lib/csvParser';
import toast from 'react-hot-toast';

// Exact 11 immutable content types
const ALLOWED_CONTENT_TYPES = [
  'question',
  'shloka',
  'story',
  'deity',
  'festival',
  'tradition',
  'philosophy',
  'scripture',
  'symbol',
  'temple',
  'discovery',
] as const;

type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

interface CategoryMapItem {
  id: string;
  slug: string;
  name_en: string;
}

interface SubtopicMapItem {
  id: string;
  slug: string;
  category_id: string;
  name_en: string;
}

interface ValidatedRow {
  rowIndex: number;
  isValid: boolean;
  errors: string[];
  data: {
    type: AllowedContentType;
    category_slug: string;
    subtopic_slug?: string;
    slug: string;
    status: 'published' | 'draft' | 'archived';
    sort_order: number;
    reading_time_minutes: number;
    title_en?: string;
    short_intro_en?: string;
    body_en?: string;
    title_hi?: string;
    short_intro_hi?: string;
    body_hi?: string;
    title_mr?: string;
    short_intro_mr?: string;
    body_mr?: string;
    shloka_chapter?: string;
    shloka_verse?: string;
    shloka_sanskrit?: string;
  };
  resolvedCategory?: CategoryMapItem;
  resolvedSubtopic?: SubtopicMapItem;
}

export const BulkImport: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reference data for validation
  const [categories, setCategories] = useState<CategoryMapItem[]>([]);
  const [subtopics, setSubtopics] = useState<SubtopicMapItem[]>([]);
  const [existingSlugs, setExistingSlugs] = useState<Set<string>>(new Set());
  const [loadingMetadata, setLoadingMetadata] = useState(true);

  // File & Parsing states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [parsingError, setParsingError] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<'all' | 'valid' | 'invalid'>('all');

  // Import Execution states
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const [importResult, setImportResult] = useState<{
    successful: number;
    failed: number;
    failedDetails: Array<{ slug: string; error: string }>;
  } | null>(null);

  // Load database metadata for reference validation
  const loadMetadata = async () => {
    try {
      setLoadingMetadata(true);

      const [catRes, subRes, slugRes] = await Promise.all([
        supabase.from('categories').select('id, slug, name_en'),
        supabase.from('subtopics').select('id, slug, category_id, name_en'),
        supabase.from('content_items').select('slug'),
      ]);

      if (catRes.error) throw catRes.error;
      if (subRes.error) throw subRes.error;
      if (slugRes.error) throw slugRes.error;

      setCategories((catRes.data as CategoryMapItem[]) || []);
      setSubtopics((subRes.data as SubtopicMapItem[]) || []);

      const slugs = new Set<string>();
      (slugRes.data || []).forEach((row) => {
        if (row.slug) slugs.add(row.slug.toLowerCase().trim());
      });
      setExistingSlugs(slugs);
    } catch (err: any) {
      console.error('Error loading metadata for bulk import:', err);
      toast.error('Failed to load database categories and slugs for validation.');
    } finally {
      setLoadingMetadata(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  // CSV Template Generator
  const downloadTemplate = () => {
    const headers = [
      'type',
      'category_slug',
      'subtopic_slug',
      'slug',
      'status',
      'sort_order',
      'reading_time_minutes',
      'title_en',
      'short_intro_en',
      'body_en',
      'title_hi',
      'short_intro_hi',
      'body_hi',
      'title_mr',
      'short_intro_mr',
      'body_mr',
      'shloka_chapter',
      'shloka_verse',
      'shloka_sanskrit',
    ];

    const sampleRow1 = [
      'shloka',
      'scriptures',
      'bhagavad-gita',
      'bg-02-47-sample',
      'published',
      '1',
      '3',
      'Karma Yoga: Focus on Action',
      'The foundational verse of Karma Yoga in the Bhagavad Gita.',
      'You have a right to perform your prescribed duties, but you are not entitled to the fruits of your actions.',
      'कर्मण्येवाधिकारस्ते: कर्म योग का मूल सिद्धांत',
      'भगवद्गीता का अत्यंत प्रसिद्ध और मार्गदर्शक श्लोक।',
      'कर्म करने में ही तुम्हारा अधिकार है, फल में कभी नहीं। कर्मफल के निमित्त मत बनो।',
      'कर्मण्येवाधिकारस्ते: कर्मयोगाचे मूळ सूत्र',
      'भगवद्गीतेतील अत्यंत प्रसिद्ध आणि मार्गदर्शक श्लोक.',
      'कर्म करण्याचाच तुला अधिकार आहे, फळावर कधीही नाही.',
      '2',
      '47',
      'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन। मा कर्मफलहेतुर्भूर्मा ते सङ्गोऽस्त्वकर्मणि॥',
    ];

    const sampleRow2 = [
      'philosophy',
      'philosophy',
      '',
      'concept-of-dharma-foundations',
      'published',
      '2',
      '5',
      'The Essence of Dharma',
      'Understanding cosmic order, duty, and righteous living in Sanatana tradition.',
      'Dharma signifies behaviors that are considered to be in accord with the order that makes life and universe possible.',
      'धर्म का वास्तविक अर्थ और महत्त्व',
      'सनातन परम्परा में धर्म, कर्तव्य और ब्रह्मांडीय संतुलन की व्याख्या।',
      'धर्म वह तत्व है जो संपूर्ण सृष्टि को धारण और पोषित करता है।',
      'धर्माचे मूळ स्वरूप आणि महत्त्व',
      'सनातन परंपरेत धर्म आणि कर्तव्याची व्याख्या.',
      'धर्म म्हणजे विश्वाचे धारण करणारे आणि संतुलन राखणारे शाश्वत तत्त्व.',
      '',
      '',
      '',
    ];

    const escapeCsv = (val: string) => {
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        sampleRow1.map(escapeCsv).join(','),
        sampleRow2.map(escapeCsv).join(','),
      ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'dharma_content_import_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('CSV template downloaded');
  };

  // Validate Parsed Rows
  const processAndValidateRows = (rawRows: Record<string, string>[]) => {
    const seenSlugsInFile = new Map<string, number>();
    const results: ValidatedRow[] = [];

    rawRows.forEach((row, index) => {
      const rowNum = index + 2; // +2 for header and 1-based index
      const rowErrors: string[] = [];

      // 1. Content Type Check
      const rawType = (row['type'] || '').toLowerCase().trim();
      if (!rawType) {
        rowErrors.push('Content "type" is required.');
      } else if (!ALLOWED_CONTENT_TYPES.includes(rawType as AllowedContentType)) {
        rowErrors.push(
          `Invalid type "${rawType}". Allowed types: ${ALLOWED_CONTENT_TYPES.join(', ')}.`
        );
      }

      // 2. Category Check
      const catSlug = (row['category_slug'] || '').toLowerCase().trim();
      let matchedCategory: CategoryMapItem | undefined;
      if (!catSlug) {
        rowErrors.push('Category slug ("category_slug") is required.');
      } else {
        matchedCategory = categories.find((c) => c.slug.toLowerCase() === catSlug);
        if (!matchedCategory) {
          rowErrors.push(`Category "${catSlug}" does not exist in the database.`);
        }
      }

      // 3. Subtopic Check (Optional)
      const subSlug = (row['subtopic_slug'] || '').toLowerCase().trim();
      let matchedSubtopic: SubtopicMapItem | undefined;
      if (subSlug) {
        matchedSubtopic = subtopics.find((s) => s.slug.toLowerCase() === subSlug);
        if (!matchedSubtopic) {
          rowErrors.push(`Subtopic "${subSlug}" does not exist in the database.`);
        }
      }

      // 4. Slug Validation
      const rawSlug = (row['slug'] || '').toLowerCase().trim();
      if (!rawSlug) {
        rowErrors.push('Content "slug" is required.');
      } else {
        // Character check: alphanumeric and hyphens
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawSlug)) {
          rowErrors.push('Slug must contain only lowercase alphanumeric characters and hyphens.');
        }

        // Existing in database check
        if (existingSlugs.has(rawSlug)) {
          rowErrors.push(`Duplicate slug: "${rawSlug}" already exists in database.`);
        }

        // Duplicate within same CSV check
        if (seenSlugsInFile.has(rawSlug)) {
          rowErrors.push(
            `Duplicate slug within file: "${rawSlug}" was already defined at row ${seenSlugsInFile.get(
              rawSlug
            )}.`
          );
        } else {
          seenSlugsInFile.set(rawSlug, rowNum);
        }
      }

      // 5. Status Validation
      const rawStatus = (row['status'] || 'draft').toLowerCase().trim();
      let status: 'published' | 'draft' | 'archived' = 'draft';
      if (['published', 'draft', 'archived'].includes(rawStatus)) {
        status = rawStatus as any;
      } else {
        rowErrors.push(`Invalid status "${rawStatus}". Allowed values: published, draft, archived.`);
      }

      // 6. Numeric Fields
      const sortOrder = parseInt(row['sort_order'] || '0', 10);
      const readingTime = parseInt(row['reading_time_minutes'] || '3', 10);

      // 7. Translations Validation: At least one language must have both Title and Body
      const titleEn = (row['title_en'] || '').trim();
      const bodyEn = (row['body_en'] || '').trim();
      const shortIntroEn = (row['short_intro_en'] || '').trim();

      const titleHi = (row['title_hi'] || '').trim();
      const bodyHi = (row['body_hi'] || '').trim();
      const shortIntroHi = (row['short_intro_hi'] || '').trim();

      const titleMr = (row['title_mr'] || '').trim();
      const bodyMr = (row['body_mr'] || '').trim();
      const shortIntroMr = (row['short_intro_mr'] || '').trim();

      const hasEnglish = !!(titleEn && bodyEn);
      const hasHindi = !!(titleHi && bodyHi);
      const hasMarathi = !!(titleMr && bodyMr);

      if (!hasEnglish && !hasHindi && !hasMarathi) {
        rowErrors.push(
          'At least one language must have both Title and Body filled (English, Hindi, or Marathi).'
        );
      }

      // 8. Shloka Specific Validation
      const shlokaChapter = (row['shloka_chapter'] || '').trim();
      const shlokaVerse = (row['shloka_verse'] || '').trim();
      const shlokaSanskrit = (row['shloka_sanskrit'] || '').trim();

      if (rawType === 'shloka') {
        if (!shlokaChapter) rowErrors.push('Shloka requires "shloka_chapter".');
        if (!shlokaVerse) rowErrors.push('Shloka requires "shloka_verse".');
        if (!shlokaSanskrit) rowErrors.push('Shloka requires "shloka_sanskrit" (verse text).');
      }

      results.push({
        rowIndex: rowNum,
        isValid: rowErrors.length === 0,
        errors: rowErrors,
        data: {
          type: rawType as AllowedContentType,
          category_slug: catSlug,
          subtopic_slug: subSlug || undefined,
          slug: rawSlug,
          status,
          sort_order: isNaN(sortOrder) ? 0 : sortOrder,
          reading_time_minutes: isNaN(readingTime) ? 3 : readingTime,
          title_en: titleEn || undefined,
          short_intro_en: shortIntroEn || undefined,
          body_en: bodyEn || undefined,
          title_hi: titleHi || undefined,
          short_intro_hi: shortIntroHi || undefined,
          body_hi: bodyHi || undefined,
          title_mr: titleMr || undefined,
          short_intro_mr: shortIntroMr || undefined,
          body_mr: bodyMr || undefined,
          shloka_chapter: shlokaChapter || undefined,
          shloka_verse: shlokaVerse || undefined,
          shloka_sanskrit: shlokaSanskrit || undefined,
        },
        resolvedCategory: matchedCategory,
        resolvedSubtopic: matchedSubtopic,
      });
    });

    setValidatedRows(results);
  };

  // Handle File Input Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setParsingError('Please select a valid .csv file.');
      toast.error('Selected file is not a CSV');
      return;
    }

    setSelectedFile(file);
    setParsingError(null);
    setImportResult(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) {
        setParsingError('The selected CSV file appears to be empty.');
        return;
      }

      const { headers, rows, errors } = parseCSV(text);

      if (errors.length > 0) {
        setParsingError(errors.join(' '));
        toast.error('Failed to parse CSV file.');
        return;
      }

      if (rows.length === 0) {
        setParsingError('No data rows found in the CSV file.');
        return;
      }

      // Verify essential header columns
      const requiredColumns = ['type', 'category_slug', 'slug'];
      const missingCols = requiredColumns.filter((col) => !headers.includes(col));
      if (missingCols.length > 0) {
        setParsingError(
          `Missing required header column(s): ${missingCols.join(', ')}. Please use the template.`
        );
        return;
      }

      processAndValidateRows(rows);
      toast.success(`Parsed ${rows.length} rows from CSV`);
    };

    reader.onerror = () => {
      setParsingError('Failed to read the file. Please try again.');
    };

    reader.readAsText(file);
  };

  // Clear Uploaded File
  const handleReset = () => {
    setSelectedFile(null);
    setValidatedRows([]);
    setParsingError(null);
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Execute Batch Import
  const handleExecuteImport = async () => {
    const validRowsToImport = validatedRows.filter((r) => r.isValid);
    if (validRowsToImport.length === 0) {
      toast.error('No valid rows available to import.');
      return;
    }

    try {
      setIsImporting(true);
      setImportProgress({ current: 0, total: validRowsToImport.length });

      let successCount = 0;
      let failureCount = 0;
      const failures: Array<{ slug: string; error: string }> = [];

      for (let i = 0; i < validRowsToImport.length; i++) {
        const item = validRowsToImport[i];
        setImportProgress({ current: i + 1, total: validRowsToImport.length });

        try {
          const categoryId = item.resolvedCategory?.id;
          if (!categoryId) {
            throw new Error(`Category ${item.data.category_slug} could not be resolved.`);
          }

          // 1. Insert into content_items
          const { data: insertedItem, error: itemErr } = await supabase
            .from('content_items')
            .insert([
              {
                type: item.data.type,
                category_id: categoryId,
                subtopic_id: item.resolvedSubtopic?.id || null,
                slug: item.data.slug,
                status: item.data.status,
                published_at: item.data.status === 'published' ? new Date().toISOString() : null,
                reading_time_minutes: item.data.reading_time_minutes || 3,
                sort_order: item.data.sort_order || 0,
                is_multi_scene: false,
              },
            ])
            .select('id')
            .single();

          if (itemErr) throw itemErr;

          const contentId = insertedItem.id;

          // 2. Insert into content_translations
          const translationsToInsert: Array<{
            content_id: string;
            language: 'en' | 'hi' | 'mr';
            title: string;
            short_intro?: string | null;
            body?: string | null;
          }> = [];

          if (item.data.title_en || item.data.body_en) {
            translationsToInsert.push({
              content_id: contentId,
              language: 'en',
              title: item.data.title_en || item.data.slug,
              short_intro: item.data.short_intro_en || null,
              body: item.data.body_en || null,
            });
          }

          if (item.data.title_hi || item.data.body_hi) {
            translationsToInsert.push({
              content_id: contentId,
              language: 'hi',
              title: item.data.title_hi || item.data.slug,
              short_intro: item.data.short_intro_hi || null,
              body: item.data.body_hi || null,
            });
          }

          if (item.data.title_mr || item.data.body_mr) {
            translationsToInsert.push({
              content_id: contentId,
              language: 'mr',
              title: item.data.title_mr || item.data.slug,
              short_intro: item.data.short_intro_mr || null,
              body: item.data.body_mr || null,
            });
          }

          if (translationsToInsert.length > 0) {
            const { error: transErr } = await supabase
              .from('content_translations')
              .insert(translationsToInsert);

            if (transErr) throw transErr;
          }

          // 3. Insert into shlokas (if type is shloka)
          if (item.data.type === 'shloka') {
            const { error: shlokaErr } = await supabase.from('shlokas').insert([
              {
                content_id: contentId,
                chapter: item.data.shloka_chapter ? String(item.data.shloka_chapter) : null,
                verse: item.data.shloka_verse ? String(item.data.shloka_verse) : null,
                sanskrit: item.data.shloka_sanskrit || '',
              },
            ]);

            if (shlokaErr) throw shlokaErr;
          }

          successCount++;
        } catch (rowErr: any) {
          console.error(`Error importing row ${item.rowIndex} (${item.data.slug}):`, rowErr);
          failureCount++;
          failures.push({
            slug: item.data.slug,
            error: rowErr.message || 'Database insert failed.',
          });
        }
      }

      setImportResult({
        successful: successCount,
        failed: failureCount,
        failedDetails: failures,
      });

      if (successCount > 0) {
        toast.success(`Successfully imported ${successCount} content items!`);
      }
      if (failureCount > 0) {
        toast.error(`${failureCount} items failed to import. See details below.`);
      }

      // Reload metadata cache so new slugs are recognized
      loadMetadata();
    } catch (err: any) {
      console.error('Fatal batch import error:', err);
      toast.error('An unexpected error interrupted the import process.');
    } finally {
      setIsImporting(false);
      setImportProgress(null);
    }
  };

  const validCount = validatedRows.filter((r) => r.isValid).length;
  const invalidCount = validatedRows.length - validCount;

  const displayedRows = validatedRows.filter((row) => {
    if (viewFilter === 'valid') return row.isValid;
    if (viewFilter === 'invalid') return !row.isValid;
    return true;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-neutral-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">
              Bulk Management
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">
            Bulk Content Import
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Upload CSV spreadsheets to batch-create shlokas, festivals, philosophy, and deity content items.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-orange-600" />
            <span>Download CSV Template</span>
          </button>

          <Link
            to="/content"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-200/90 rounded-lg transition-colors"
          >
            <span>Library</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Notice Banner: Multi-scene Stories & Validation rules */}
      <div className="p-4 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs text-amber-900 flex items-start gap-3">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-semibold block">Important Import Guidelines:</span>
          <p className="text-amber-800 text-[11px] leading-relaxed">
            • <strong>Multi-scene Stories:</strong> Multi-scene story format is currently not supported via bulk CSV (single-scene stories can be imported). For multi-scene visual stories, please use the interactive Content Editor.<br />
            • <strong>Strict Slug Uniqueness:</strong> Slugs must not exist in the database or repeat in the CSV.<br />
            • <strong>Client-Side Parsing:</strong> Files are parsed securely in your browser; only verified records are dispatched to Supabase.
          </p>
        </div>
      </div>

      {/* Upload Zone */}
      {!selectedFile && (
        <div className="bg-white rounded-2xl border-2 border-dashed border-neutral-300 hover:border-orange-500/80 p-8 sm:p-12 text-center transition-all bg-neutral-50/30">
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto border border-orange-200/80 shadow-xs">
              <UploadCloud className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Select CSV Spreadsheet to Import
              </h3>
              <p className="text-xs text-neutral-500 mt-1">
                Drag and drop your prepared CSV file here, or click to browse your files.
              </p>
            </div>

            <div className="pt-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
                id="bulk-csv-upload"
              />
              <label
                htmlFor="bulk-csv-upload"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-xl transition-colors shadow-xs cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Browse CSV File</span>
              </label>
            </div>

            <p className="text-[11px] text-neutral-400">
              Only standard RFC 4180 CSV files up to 5MB supported.
            </p>
          </div>
        </div>
      )}

      {/* Parsing Error Banner */}
      {parsingError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{parsingError}</span>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
          >
            Dismiss & Re-upload
          </button>
        </div>
      )}

      {/* File Loaded & Preview Section */}
      {selectedFile && validatedRows.length > 0 && (
        <div className="space-y-4">
          {/* File Header Bar */}
          <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-neutral-900 block truncate text-xs">
                  {selectedFile.name}
                </span>
                <span className="text-[11px] text-neutral-400 block">
                  {(selectedFile.size / 1024).toFixed(1)} KB • {validatedRows.length} total rows
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                disabled={isImporting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:text-red-700 bg-neutral-50 hover:bg-red-50 border border-neutral-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove File</span>
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={isImporting || validCount === 0}
                className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isImporting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      Importing ({importProgress?.current}/{importProgress?.total})...
                    </span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Import {validCount} Valid Items</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Validation Summary Metrics */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
              <span className="text-[11px] text-neutral-500 font-medium block">Total Parsed</span>
              <span className="text-lg font-bold text-neutral-900 mt-0.5 block">
                {validatedRows.length}
              </span>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
              <span className="text-[11px] text-emerald-700 font-medium block">Ready to Import</span>
              <span className="text-lg font-bold text-emerald-800 mt-0.5 block">{validCount}</span>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-neutral-200/80 shadow-2xs">
              <span className="text-[11px] text-red-700 font-medium block">Invalid (Blocked)</span>
              <span className="text-lg font-bold text-red-800 mt-0.5 block">{invalidCount}</span>
            </div>
          </div>

          {/* Import Result Notification */}
          {importResult && (
            <div
              className={`p-4 rounded-xl border text-xs ${
                importResult.failed === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Import Execution Finished
                </span>
                <Link
                  to="/content"
                  className="font-semibold underline hover:text-neutral-900"
                >
                  View Content Library →
                </Link>
              </div>
              <p>
                Successfully imported <strong>{importResult.successful}</strong> items.
                {importResult.failed > 0 && (
                  <span>
                    {' '}
                    (<strong>{importResult.failed}</strong> rows failed to insert)
                  </span>
                )}
              </p>

              {importResult.failedDetails.length > 0 && (
                <div className="mt-2 pt-2 border-t border-amber-200/60 space-y-1">
                  {importResult.failedDetails.map((f, idx) => (
                    <div key={idx} className="text-[11px] text-red-700 font-mono">
                      • /{f.slug}: {f.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Filter Tabs */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 bg-neutral-100/70 p-1 rounded-lg border border-neutral-200/60">
              <button
                type="button"
                onClick={() => setViewFilter('all')}
                className={`px-3 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                  viewFilter === 'all'
                    ? 'bg-white text-neutral-900 font-semibold shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                All Rows ({validatedRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewFilter('valid')}
                className={`px-3 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                  viewFilter === 'valid'
                    ? 'bg-white text-emerald-800 font-semibold shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Valid ({validCount})
              </button>
              <button
                type="button"
                onClick={() => setViewFilter('invalid')}
                className={`px-3 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                  viewFilter === 'invalid'
                    ? 'bg-white text-red-800 font-semibold shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Invalid ({invalidCount})
              </button>
            </div>

            <span className="text-[11px] text-neutral-400">
              Showing {displayedRows.length} rows
            </span>
          </div>

          {/* Preview Table */}
          <div className="bg-white rounded-xl border border-neutral-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-neutral-50/80 border-b border-neutral-200/80 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-3 w-12 text-center">Row</th>
                    <th className="py-3 px-3 w-24">Status</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Slug</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Title Preview</th>
                    <th className="py-3 px-3 text-center">Languages</th>
                    <th className="py-3 px-3">Validation Details</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-neutral-100">
                  {displayedRows.map((row) => {
                    const title =
                      row.data.title_en ||
                      row.data.title_hi ||
                      row.data.title_mr ||
                      row.data.slug;

                    return (
                      <tr
                        key={row.rowIndex}
                        className={`hover:bg-neutral-50/60 transition-colors ${
                          !row.isValid ? 'bg-red-50/20' : ''
                        }`}
                      >
                        {/* Row # */}
                        <td className="py-3 px-3 text-center font-mono text-[11px] text-neutral-400">
                          {row.rowIndex}
                        </td>

                        {/* Status Check */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-800 border border-red-200">
                              <XCircle className="w-3 h-3 text-red-600" />
                              Invalid
                            </span>
                          )}
                        </td>

                        {/* Content Type */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-800 capitalize border border-neutral-200 font-mono">
                            {row.data.type || '—'}
                          </span>
                        </td>

                        {/* Slug */}
                        <td className="py-3 px-3 font-mono text-[11px] text-neutral-700 max-w-[150px] truncate">
                          /{row.data.slug}
                        </td>

                        {/* Category */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="text-neutral-700 text-xs">
                            {row.resolvedCategory?.name_en || row.data.category_slug}
                          </span>
                          {row.resolvedSubtopic && (
                            <span className="text-[10px] text-neutral-400 block">
                              › {row.resolvedSubtopic.name_en}
                            </span>
                          )}
                        </td>

                        {/* Title Preview */}
                        <td className="py-3 px-3 font-medium text-neutral-900 max-w-[180px] truncate">
                          {title}
                        </td>

                        {/* Languages Available */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            {row.data.title_en && (
                              <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold font-mono">
                                EN
                              </span>
                            )}
                            {row.data.title_hi && (
                              <span className="px-1.5 py-0.2 rounded bg-orange-50 text-orange-800 border border-orange-200 text-[10px] font-bold font-sans">
                                HI
                              </span>
                            )}
                            {row.data.title_mr && (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold font-sans">
                                MR
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Validation Error Details */}
                        <td className="py-3 px-3 text-xs">
                          {row.isValid ? (
                            <span className="text-[11px] text-emerald-700 font-medium">
                              All checks passed
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              {row.errors.map((err, errIdx) => (
                                <span
                                  key={errIdx}
                                  className="text-[11px] text-red-600 block leading-tight"
                                >
                                  • {err}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BulkImport;
