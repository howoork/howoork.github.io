import { useRef } from 'react'
import { ImagePlus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'

type NewsImagePickerProps = {
  id: string
  file: File | null
  onFileChange: (file: File | null) => void
  disabled?: boolean
}

export function NewsImagePicker({ id, file, onFileChange, disabled = false }: NewsImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  function clearSelection() {
    onFileChange(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        aria-label="Фотография новости"
        disabled={disabled}
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0] ?? null
          event.currentTarget.value = ''
          onFileChange(selected)
        }}
      />
      <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={disabled}>
        <ImagePlus />
        Выбрать файл
      </Button>
      <span className="max-w-full break-all text-sm text-muted-foreground" aria-live="polite">
        {file ? `(${file.name})` : '(файл не выбран)'}
      </span>
      {file && (
        <Button type="button" variant="ghost" size="sm" onClick={clearSelection} disabled={disabled}>
          <X />
          Убрать выбор
        </Button>
      )}
    </div>
  )
}
