'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react'
import { downloadCSV, downloadExcel } from '@/lib/export-utils'
import { useToast } from '@/hooks/use-toast'

interface ExportMenuProps {
  /** Function that returns the data to export */
  getData: () => Record<string, unknown>[] | Promise<Record<string, unknown>[]>
  /** Base filename (without extension) */
  filename: string
  /** Optional sheet name for Excel */
  sheetName?: string
  /** Button variant */
  variant?: 'outline' | 'ghost' | 'default'
  /** Button size */
  size?: 'sm' | 'default' | 'icon'
}

export function ExportMenu({
  getData,
  filename,
  sheetName = 'Data',
  variant = 'outline',
  size = 'sm',
}: ExportMenuProps) {
  const [exporting, setExporting] = useState(false)
  const { toast } = useToast()
  const t = useTranslations('common.export')

  const handleExport = async (format: 'csv' | 'xlsx') => {
    setExporting(true)
    try {
      const data = await getData()
      if (!data || data.length === 0) {
        toast({ title: t('noData'), description: t('nothingToExport'), variant: 'destructive' })
        return
      }
      if (format === 'csv') {
        downloadCSV(data, filename)
      } else {
        await downloadExcel(data, filename, sheetName)
      }
      toast({
        title: t('success'),
        description: t('rowsExported', { count: data.length, format: format.toUpperCase() }),
      })
    } catch {
      toast({
        title: t('failed'),
        description: t('error'),
        variant: 'destructive',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size={size} disabled={exporting}>
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <Download className="h-4 w-4 mr-2" />
          )}
          {t('button')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => handleExport('csv')}>
          <FileText className="h-4 w-4 mr-2" />
          {t('csv')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleExport('xlsx')}>
          <FileSpreadsheet className="h-4 w-4 mr-2" />
          {t('excel')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
