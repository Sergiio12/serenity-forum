import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { ManagedTag } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';

const EMPTY_PAGE = { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 };

const buildTag = (over: Partial<ManagedTag> = {}): ManagedTag => ({
  slug: 'salud-mental',
  title: 'Salud mental',
  useCount: 4,
  aliases: [],
  ...over,
});

describe('AdminComponent — vocabulario de etiquetas', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let aliasCalls: Array<{ slug: string; alias: string }>;
  let removeCalls: Array<{ slug: string; alias: string }>;
  let mergeCalls: Array<{ source: string; target: string }>;
  let confirmAnswer: boolean;

  const setup = (): AdminComponent => {
    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true } },
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        {
          provide: ForumApi,
          useValue: {
            members: () => of(EMPTY_PAGE),
            search: () => of({ query: '', threads: EMPTY_PAGE, posts: EMPTY_PAGE, members: EMPTY_PAGE }),
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            managedTags: () => of([buildTag()]),
            addTagAlias: (slug: string, alias: string) => {
              aliasCalls.push({ slug, alias });
              return of(buildTag({ aliases: ['crisis'] }));
            },
            removeTagAlias: (slug: string, alias: string) => {
              removeCalls.push({ slug, alias });
              return of(buildTag());
            },
            mergeTags: (source: string, target: string) => {
              mergeCalls.push({ source, target });
              return of(buildTag({ aliases: ['antiguo', source] }));
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: { error: () => undefined, info: () => undefined, success: () => undefined },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: async () => confirmAnswer,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    aliasCalls = [];
    removeCalls = [];
    mergeCalls = [];
    confirmAnswer = true;
  });

  it('añade y retira un sinónimo usando el slug canónico y refresca la tarjeta', () => {
    const component = setup();
    component.selectTab('tags');
    component.aliasTarget.set('salud-mental');
    component.newAlias.set('  crisis  ');
    component.addAlias();

    expect(aliasCalls).toEqual([{ slug: 'salud-mental', alias: 'crisis' }]);
    expect(component.managedTags()[0].aliases).toEqual(['crisis']);

    component.removeAlias(component.managedTags()[0], 'crisis');
    expect(removeCalls).toEqual([{ slug: 'salud-mental', alias: 'crisis' }]);
    expect(component.managedTags()[0].aliases).toEqual([]);
  });

  it('no fusiona sin confirmación y, al aceptar, quita origen y conserva el alias', async () => {
    const component = setup();
    component.selectTab('tags');
    component.tagMergeSource.set('antiguo');
    component.tagMergeTarget.set('salud-mental');

    confirmAnswer = false;
    await component.mergeTags();
    expect(mergeCalls).toEqual([]);

    confirmAnswer = true;
    await component.mergeTags();
    expect(mergeCalls).toEqual([{ source: 'antiguo', target: 'salud-mental' }]);
    expect(component.managedTags()[0].aliases).toContain('antiguo');
    expect(component.tagMergeSource()).toBe('');
    expect(component.tagMergeTarget()).toBe('');
  });
});
