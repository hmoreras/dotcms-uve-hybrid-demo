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
 * In the editor: the PIM data is shown read-only, and the shortcut to the PIM is in the
 * section's edit form. No sync and no edit controls: product data is owned by the PIM.
 */
@Component({
  selector: 'demo-product-specs',
  imports: [DotCMSShowWhenDirective, RendererBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="relative my-10 rounded-2xl border border-line bg-surface p-6 shadow-sm md:p-8">
      <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="angular" />
      <div *dotCMSShowWhen="UVE_MODE.EDIT"
        class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-strong">
        <span>Product data comes from the <strong>PIM</strong> (read-only here). In dotCMS you only choose the SKU: <code class="font-mono">{{ sku() }}</code></span>
        <!-- No link here: UVE's iframe sandbox has no allow-popups, so a new tab can't open from
             the page. The "Open in PIM" link lives in this section's edit form (PIM preview field). -->
        <span>To open it in the PIM, edit this section and use <strong>Open in PIM</strong>.</span>
      </div>
      @if (product(); as p) {
        <p class="eyebrow text-muted">{{ p.segment }} · {{ p.category }}</p>
        <h2 class="mt-2 text-3xl font-semibold text-ink">{{ p.name }}</h2>
        <dl class="mt-6 grid gap-x-10 sm:grid-cols-2">
          @for (s of p.specs; track s.label) {
            <div class="flex justify-between gap-4 border-b border-line py-2.5 text-sm">
              <dt class="text-muted">{{ s.label }}</dt><dd class="text-right font-mono text-[0.8rem] font-medium text-ink">{{ s.value }}</dd>
            </div>
          }
        </dl>
        @if (p.sustainability) { <p class="mt-5 inline-flex rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong">♻ {{ p.sustainability }}</p> }
      } @else {
        <p class="text-sm text-muted">Product {{ sku() }} not found in the PIM.</p>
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
