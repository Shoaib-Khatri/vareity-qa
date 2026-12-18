'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ChevronDown,
  FileCode,
  FileText,
  Code2,
  FileJson,
  Printer,
  Copy,
  Check,
  Eye,
} from 'lucide-react';
import {
  downloadTextFile,
  generateHtmlReport,
  generateJsonReport,
  generateJUnitXmlReport,
  generateMarkdownReport,
  getReportBaseFilename,
  printHtmlReport,
} from '@/lib/report-export';
import type { ExecutionRun } from '@/lib/types';
import ReportPreviewModal from './ReportPreviewModal';

interface ExportReportMenuProps {
  run: ExecutionRun;
  disabled?: boolean;
}

export default function ExportReportMenu({ run, disabled = false }: ExportReportMenuProps) {
  const [open, setOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const baseName = getReportBaseFilename(run);

  const exportHtml = () => {
    downloadTextFile(
      generateHtmlReport(run, { includeScreenshots: true }),
      `${baseName}.html`,
      'text/html;charset=utf-8'
    );
    setOpen(false);
  };

  const exportMarkdown = () => {
    downloadTextFile(
      generateMarkdownReport(run),
      `${baseName}.md`,
      'text/markdown;charset=utf-8'
    );
    setOpen(false);
  };

  const exportJUnit = () => {
    downloadTextFile(
      generateJUnitXmlReport(run),
      `${baseName}.junit.xml`,
      'application/xml;charset=utf-8'
    );
    setOpen(false);
  };

  const exportJson = () => {
    downloadTextFile(
      generateJsonReport(run, { includeScreenshots: false }),
      `${baseName}.json`,
      'application/json;charset=utf-8'
    );
    setOpen(false);
  };

  const handlePrintPdf = () => {
    printHtmlReport(generateHtmlReport(run, { includeScreenshots: true }));
    setOpen(false);
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generateMarkdownReport(run));
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 900);
    } catch {
      setOpen(false);
    }
  };

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Report</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-80" />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 mt-1.5 w-64 bg-canvas border border-hairline rounded-xl shadow-lg py-1.5 z-40"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setShowPreview(true);
              }}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <Eye className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">Preview Report</p>
                <p className="text-[11px] text-muted">Inspect formatted QA summary</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handlePrintPdf}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <Printer className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">Print / Save as PDF</p>
                <p className="text-[11px] text-muted">Print-ready stakeholder layout</p>
              </div>
            </button>

            <div className="my-1 border-t border-hairline-soft" />

            <button
              type="button"
              role="menuitem"
              onClick={exportHtml}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <FileCode className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">HTML Report (.html)</p>
                <p className="text-[11px] text-muted">Standalone visual report &amp; captures</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={exportMarkdown}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <FileText className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">Markdown (.md)</p>
                <p className="text-[11px] text-muted">GitHub PR, Jira, or Notion ready</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={exportJUnit}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <Code2 className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">JUnit XML (.xml)</p>
                <p className="text-[11px] text-muted">CI/CD pipeline test results</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={exportJson}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-start gap-2.5 transition-colors"
            >
              <FileJson className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-ink">JSON Data (.json)</p>
                <p className="text-[11px] text-muted">Structured execution logs</p>
              </div>
            </button>

            <div className="my-1 border-t border-hairline-soft" />

            <button
              type="button"
              role="menuitem"
              onClick={() => void handleCopyMarkdown()}
              className="w-full px-3.5 py-2 text-left text-xs hover:bg-surface-soft flex items-center gap-2.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-success-icon shrink-0" />
                  <span className="font-medium text-success-text">Copied Markdown Summary</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-muted shrink-0" />
                  <span className="font-medium text-ink">Copy Markdown Summary</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {showPreview && (
        <ReportPreviewModal run={run} onClose={() => setShowPreview(false)} />
      )}
    </>
  );
}
