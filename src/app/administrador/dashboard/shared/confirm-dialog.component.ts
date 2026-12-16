import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Modal de confirmación reutilizable del panel de administración.
 * Se muestra antes de acciones destructivas (eliminar noticias, recursos, etc.)
 * para evitar borrados accidentales.
 *
 * Uso:
 *   <app-confirm-dialog *ngIf="aEliminar" titulo="¿Eliminar noticia?"
 *     [detalle]="aEliminar.titulo" [procesando]="eliminando"
 *     (confirmar)="confirmarEliminacion()" (cancelar)="aEliminar = null">
 *   </app-confirm-dialog>
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="cd-backdrop" (click)="onCancelar()">
      <section class="cd-modal" role="alertdialog" aria-modal="true" aria-labelledby="cd-title" (click)="$event.stopPropagation()">
        <div class="cd-icon" aria-hidden="true">!</div>
        <span class="cd-eyebrow">Acción permanente</span>
        <h2 id="cd-title">{{ titulo }}</h2>
        <p class="cd-text">
          {{ mensaje }}
          <strong *ngIf="detalle">“{{ detalle }}”</strong>
        </p>
        <p class="cd-warning">Esta acción no se puede deshacer.</p>
        <p class="cd-error" *ngIf="error" role="alert">{{ error }}</p>
        <footer class="cd-actions">
          <button type="button" class="cd-btn cd-secondary" [disabled]="procesando" (click)="onCancelar()">Cancelar</button>
          <button type="button" class="cd-btn cd-danger" [disabled]="procesando" (click)="confirmar.emit()">
            {{ procesando ? 'Eliminando...' : textoConfirmar }}
          </button>
        </footer>
      </section>
    </div>
  `,
  styles: [`
    .cd-backdrop { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
      padding: 20px; background: rgba(15, 23, 42, .58); backdrop-filter: blur(3px); }
    .cd-modal { width: min(440px, 100%); background: #fff; border-radius: 16px; padding: 28px 26px 22px;
      box-shadow: 0 24px 70px rgba(15, 23, 42, .28); text-align: center; animation: cd-in .16s ease-out; }
    @keyframes cd-in { from { transform: translateY(8px) scale(.98); opacity: 0; } to { transform: none; opacity: 1; } }
    .cd-icon { width: 52px; height: 52px; margin: 0 auto 12px; border-radius: 50%; background: #fee2e2; color: #b91c1c;
      display: grid; place-items: center; font-size: 26px; font-weight: 800; }
    .cd-eyebrow { display: block; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #b91c1c; }
    h2 { margin: 6px 0 10px; font-size: 20px; color: #0f172a; }
    .cd-text { margin: 0; color: #334155; font-size: 14px; line-height: 1.5; }
    .cd-text strong { display: block; margin-top: 4px; color: #0f172a; word-break: break-word; }
    .cd-warning { margin: 10px 0 0; color: #64748b; font-size: 12px; }
    .cd-error { margin: 12px 0 0; padding: 8px 10px; border-radius: 8px; background: #fee2e2; color: #b91c1c; font-size: 13px; }
    .cd-actions { display: flex; gap: 10px; justify-content: center; margin-top: 22px; }
    .cd-btn { min-width: 130px; border: 0; border-radius: 10px; padding: 10px 16px; font-weight: 700; font-size: 14px; cursor: pointer; }
    .cd-btn:disabled { opacity: .6; cursor: wait; }
    .cd-secondary { background: #e2e8f0; color: #334155; }
    .cd-danger { background: #dc2626; color: #fff; }
    .cd-danger:hover:not(:disabled) { background: #b91c1c; }
  `]
})
export class ConfirmDialogComponent {
  @Input() titulo = '¿Confirmar eliminación?';
  @Input() mensaje = 'Se eliminará definitivamente:';
  @Input() detalle = '';
  @Input() textoConfirmar = 'Eliminar';
  @Input() procesando = false;
  @Input() error = '';
  @Output() confirmar = new EventEmitter<void>();
  @Output() cancelar = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onCancelar(): void {
    if (!this.procesando) this.cancelar.emit();
  }
}
