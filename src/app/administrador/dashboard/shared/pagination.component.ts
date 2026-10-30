import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pagination.component.html',
  styleUrl: './pagination.component.css'
})
export class PaginationComponent {
  @Input() currentPage = 1;
  @Input() totalPages = 1;
  @Output() pageChange = new EventEmitter<number>();

  get visiblePages(): number[] {
    const total = Math.max(1, Math.floor(this.totalPages));
    const count = Math.min(5, total);
    const start = Math.max(1, Math.min(this.currentPage - 2, total - count + 1));
    return Array.from({ length: count }, (_value, index) => start + index);
  }

  get firstVisiblePage(): number {
    return this.visiblePages[0] || 1;
  }

  get lastVisiblePage(): number {
    return this.visiblePages[this.visiblePages.length - 1] || 1;
  }

  goToPage(page: number): void {
    if (Number.isInteger(page) && page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.pageChange.emit(page);
    }
  }
}
