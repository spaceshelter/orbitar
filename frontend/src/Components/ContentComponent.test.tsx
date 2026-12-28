import React from 'react'

import { createRoot, Root } from 'react-dom/client'

import ContentComponent, { LARGE_AUTO_CUT } from './ContentComponent'

/* eslint-disable react/forbid-elements -- the UI kit button is mocked with a raw button */

jest.mock('../index', () => ({ FakeRoot: () => null }))
jest.mock('../AppState/AppState', () => ({ useAppState: () => ({}) }))
jest.mock('../Theme/ThemeProvider', () => ({ useTheme: () => ({}) }))
jest.mock('../Services/ObserverService', () => ({ observeOnHidden: jest.fn() }))
jest.mock('./GalleryComponent', () => ({ __esModule: true, default: () => null }))
jest.mock('./InternalLinkExpandComponent', () => ({ __esModule: true, default: () => null }))
jest.mock('./OAuth2AppCardModalComponent', () => ({ OAuthEmbeddedAppComponent: () => null }))
jest.mock('./SecretMailbox', () => ({ SecretMailDecoderForm: () => null, SecretMailEncoderForm: () => null }))
jest.mock('./TelegramEmbed', () => ({ __esModule: true, default: () => null }))
jest.mock('./TwitterEmbed', () => ({ __esModule: true, default: () => null }))
jest.mock('./UserProfileSettings', () => ({}))
jest.mock('@components/Poll/PollComponent', () => ({ PollComponent: () => null }), { virtual: true })
jest.mock(
  '@ui/Button',
  () => ({ __esModule: true, default: ({ children }: React.ComponentProps<'button'>) => <button>{children}</button> }),
  { virtual: true },
)

describe('ContentComponent', () => {
  const getBoundingClientRect = Element.prototype.getBoundingClientRect
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    Element.prototype.getBoundingClientRect = () => ({ height: LARGE_AUTO_CUT + 251 }) as DOMRect
    container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
  })

  afterEach(() => {
    root.unmount()
    container.remove()
    Element.prototype.getBoundingClientRect = getBoundingClientRect
  })

  test('cuts long content before it is shown', async () => {
    // no act(): it would also run what React does after the browser has shown the content
    const htmlWhenAdded = new Promise<string>((resolve) => {
      new MutationObserver((_, observer) => {
        observer.disconnect()
        resolve(container.innerHTML)
      }).observe(container, { childList: true })
    })
    root.render(<ContentComponent content='long text' autoCut={LARGE_AUTO_CUT} />)

    expect(await htmlWhenAdded).toContain('Читать дальше')
  })
})
