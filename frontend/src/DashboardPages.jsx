import parse from 'html-react-parser';
import headerMarkup from './Header.html?raw';
import landingMarkup from './LandingPage.html?raw';
import comparisonMarkup from './ComparisonPage.html?raw';
import simulationMarkup from './SimulationPage.html?raw';
import yoloMarkup from './YoloPage.html?raw';
import AnalyticsPage from './AnalyticsPage.jsx';

function PageMarkup({ markup }) {
  return <>{parse(markup.replace(/\r/g, ''))}</>;
}

export function DashboardPages({ analytics, comparison, connected, onRunComparison }) {
  return (
    <>
      <PageMarkup markup={headerMarkup} />
      <PageMarkup markup={landingMarkup} />
      <PageMarkup markup={comparisonMarkup} />
      <PageMarkup markup={simulationMarkup} />
      <PageMarkup markup={yoloMarkup} />
      <AnalyticsPage
        analytics={analytics}
        comparison={comparison}
        connected={connected}
        onRunComparison={onRunComparison}
      />
    </>
  );
}
