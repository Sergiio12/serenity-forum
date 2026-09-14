import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { NewConversationComponent } from './new-conversation.component';

describe('NewConversationComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewConversationComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (): NewConversationComponent => {
    const fixture = TestBed.createComponent(NewConversationComponent);
    fixture.detectChanges();
    http.expectOne('/api/members?page=0&size=50&sort=points')
      .flush({ items: [], page: 0, size: 50, totalElements: 0, totalPages: 0 });
    return fixture.componentInstance;
  };

  it('appends member chips instead of replacing the recipient list', () => {
    const component = create();
    component.addRecipient('nube_tinta');
    component.addRecipient('apuntes_y_cafe');
    expect(component.recipients()).toBe('nube_tinta, apuntes_y_cafe');
  });

  it('does not duplicate a recipient that is already in the list', () => {
    const component = create();
    component.addRecipient('nube_tinta');
    component.addRecipient('nube_tinta');
    component.addRecipient(' admin ');
    component.addRecipient('admin');
    expect(component.recipients()).toBe('nube_tinta, admin');
  });

  it('recognizes recipients written by hand, with or without spaces', () => {
    const component = create();
    component.recipients.set('nube_tinta ,  apuntes_y_cafe');
    expect(component.hasRecipient('nube_tinta')).toBe(true);
    expect(component.hasRecipient('apuntes_y_cafe')).toBe(true);
    expect(component.hasRecipient('otra_persona')).toBe(false);
  });

  it('keeps recipients already present and appends the new one at the end', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.addRecipient('apuntes_y_cafe');
    expect(component.recipients()).toBe('nube_tinta, apuntes_y_cafe');
  });
});
