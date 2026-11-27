import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';

import { DotCMSShowWhenDirective } from '@dotcms/angular';
import { UVE_MODE } from '@dotcms/types';

import { RendererBadgeComponent } from './renderer-badge.component';

type PimProduct = {
  sku: string;
  name: string;
  segment: string;
  category: string;
  specs: { label: string; value: string }[];
  sustainability?: string;
  lastSyncedFromErp?: string;
};

/**
 * Data-bound placeholder: dotCMS only holds a reference (the SKU). Angular replaces it
 * with data from the PIM, which dotCMS does not know about.
 * In the editor: the PIM data is shown read-only and there is a shortcut to the
 * PIM. No sync and no edit controls: product data is owned by the PIM.
 */
@Component({
  selector: 'demo-product-specs',
  imports: [DotCMSShowWhenDirective, RendererBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="relative my-8 rounded-lg border border-slate-200 bg-white p-6">
      <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="angular" />
      <div *dotCMSShowWhen="UVE_MODE.EDIT"
        class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-sky-50 px-4 py-3 text-sm text-sky-900">
        <span>Product data comes from the <strong>PIM</strong> (read-only here). In dotCMS you only choose the SKU: <code class="font-mono">{{ sku() }}</code></span>
        <a class="rounded bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800" [href]="'/pim-mock/' + sku()" target="_blank" rel="noopener">Open in PIM ↗</a>
      </div>
      @if (product(); as p) {
        <p class="text-xs uppercase tracking-wide text-slate-500">{{ p.segment }} · {{ p.category }}</p>
        <h2 class="mt-1 text-2xl font-semibold text-slate-900">{{ p.name }}</h2>
        <dl class="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
          @for (s of p.specs; track s.label) {
            <div class="flex justify-between border-b border-slate-100 py-1.5 text-sm">
              <dt class="text-slate-500">{{ s.label }}</dt><dd class="font-medium text-slate-900">{{ s.value }}</dd>
            </div>
          }
        </dl>
        @if (p.sustainability) { <p class="mt-4 text-sm text-emerald-700">♻ {{ p.sustainability }}</p> }
      } @else {
        <p class="text-sm text-slate-500">Product {{ sku() }} not found in the PIM.</p>
      }
    </section>
  `,
})
export class ProductSpecsComponent {
  private readonly http = inject(HttpClient);
  contentlet = input.required<{ productSku?: string }>();
  UVE_MODE = UVE_MODE;
  sku = computed(() => (this.contentlet().productSku || '').trim());
  product = toSignal(
    toObservable(this.sku).pipe(
      switchMap((sku) => (sku ? this.http.get<PimProduct>(`/data/pim/${encodeURIComponent(sku)}`) : of(null))),
      catchError(() => of(null))
    ),
    { initialValue: null }
  );
}
