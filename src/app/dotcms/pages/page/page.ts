import { catchError, filter, map, of, startWith, switchMap, EMPTY } from 'rxjs';

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';

import { DotCMSEditablePageService, DotCMSLayoutBodyComponent, DynamicComponentEntity } from '@dotcms/angular';
import { DotCMSComposedPageResponse, DotCMSPageAsset } from '@dotcms/types';

import { ERROR_COPY, ErrorComponent } from '../../../components/error/error.component';
import { LoadingComponent } from '../../../components/loading/loading.component';

const NATIVE = {
  banner: import('../../../demo/banner.component').then((c) => c.BannerComponent),
  textImage: import('../../../demo/text-image-section.component').then((c) => c.TextImageSectionComponent),
  productSpecs: import('../../../demo/product-specs.component').then((c) => c.ProductSpecsComponent),
};
const VTL = import('../../../demo/vtl-section.component').then((c) => c.VtlSectionComponent);

/**
 * Content type -> component.
 * "migrated" = after migrating some widgets to Angular components.
 * "day1"     = UVE headless turned on with the current app: every widget still renders from VTL.
 *
 * Any content type NOT listed here falls back to the generic VTL/HTML renderer, on the
 * public site and in the editor. That is the usual "generic HTML component" of hybrid apps: a new widget built
 * in the CMS shows up without deploying Angular. (The SDK's own `CustomNoComponent`
 * fallback only renders in edit mode, so the public site would show a blank section.)
 */
function componentsFor(stage: 'migrated' | 'day1'): Record<string, DynamicComponentEntity> {
  const mapped: Record<string, DynamicComponentEntity> = {
    DemoBanner: NATIVE.banner,
    DemoTextImageSection: stage === 'migrated' ? NATIVE.textImage : VTL,
    // Data-bound placeholder: always Angular (data from the PIM, not from dotCMS).
    DemoProductPlaceholder: NATIVE.productSpecs,
  };
  return new Proxy(mapped, {
    get: (target, key) => (typeof key === 'string' && !(key in target) ? VTL : target[key as string]),
  });
}

type PageResponse = { pageAsset: DotCMSPageAsset };

@Component({
  selector: 'app-page',
  imports: [DotCMSLayoutBodyComponent, LoadingComponent, ErrorComponent],
  providers: [DotCMSEditablePageService],
  templateUrl: './page.html',
  styleUrl: './page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly editablePageService = inject(DotCMSEditablePageService);
  private readonly destroyRef = inject(DestroyRef);

  pageAsset = signal<DotCMSPageAsset | null>(null);
  error = signal<{ status: number; heading: string; body: string } | null>(null);
  components = signal<Record<string, DynamicComponentEntity>>(componentsFor('migrated'));

  ngOnInit() {
    const stage = this.router.parseUrl(this.router.url).queryParams['stage'] === 'day1' ? 'day1' : 'migrated';
    this.components.set(componentsFor(stage));
    const route = this.router.url.split('?')[0] || '/';

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        map((event: NavigationEnd) => event.urlAfterRedirects.split('?')[0]),
        startWith(route),
        // The browser only sends the URL. The server decides everything else (see server.ts).
        switchMap((url: string) =>
          this.http.post<DotCMSComposedPageResponse<PageResponse>>('/data/page', { url }).pipe(
            // In the editor a page may not be published yet: the LIVE request 404s,
            // but UVE still sends the draft through the editable page service.
            catchError((err) => {
              if (this.inEditor()) return of(null as unknown as DotCMSComposedPageResponse<PageResponse>);
              // Show the error but keep listening, so the menu can still take the visitor elsewhere.
              this.showError(err);
              return EMPTY;
            })
          )
        ),
        switchMap((response) => this.editablePageService.listen<PageResponse>(response)),
        filter(Boolean),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response: DotCMSComposedPageResponse<PageResponse>) => {
          this.error.set(null);
          this.pageAsset.set(response?.pageAsset);
        },
        error: (err) => this.showError(err),
      });
  }

  private showError(err: unknown) {
    const status = err instanceof HttpErrorResponse ? (err.status ?? 500) : 500;
    const copy = ERROR_COPY[status as keyof typeof ERROR_COPY] ?? ERROR_COPY['default'];
    this.pageAsset.set(null);
    this.error.set({ status, ...copy });
  }

  private inEditor(): boolean {
    return typeof window !== 'undefined' && window.parent !== window;
  }
}
