import { useLayoutEffect, useRef } from 'react'

/**
 * Tabelas em telas pequenas: abaixo de 640 px o CSS (.rtable em index.css)
 * transforma cada linha num cartão. Este hook copia o título de cada coluna
 * (<th>) para as células (data-label), marca a 1ª célula como título do
 * cartão e a coluna de ações — sem repetir isso em cada página.
 */
export function useResponsiveTable<T extends HTMLTableElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const table = ref.current
    if (!table) return
    const labels = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
    for (const tr of table.querySelectorAll('tbody tr')) {
      const cells = [...tr.children] as HTMLElement[]
      if (cells.length === 1 && Number(cells[0].getAttribute('colspan')) > 1) {
        cells[0].classList.add('rt-full')
        continue
      }
      cells.forEach((td, i) => {
        td.dataset.label = labels[i] ?? ''
        td.classList.toggle('rt-title', i === 0)
        td.classList.toggle('rt-actions', /^aç(ões|ão)$/i.test(labels[i] ?? ''))
      })
    }
  })
  return ref
}
