import PublicNavbar from './PublicNavbar';
import Footer from './Footer';

/**
 * Public page frame: canvas background, one white sheet holding the pill nav
 * and the page, a slim footer underneath. `sheetClassName` lets a page
 * change the gap or padding inside the sheet.
 */
export default function PublicShell({ children, sheetClassName = '', bare = false, footerClassName = '' }) {
  return (
    <div className="flex min-h-[100dvh] flex-col gap-3 bg-canvas p-2 md:p-3">
      <div className={`fade flex flex-1 flex-col rounded-sheet bg-white px-4 pb-9 pt-4 sm:px-7 ${bare ? '' : 'gap-8'} ${sheetClassName}`}>
        <PublicNavbar />
        {children}
      </div>
      <Footer className={footerClassName} />
    </div>
  );
}
