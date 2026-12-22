const REPOSITORY_URL = "https://github.com/Neitong-Keo/Smart-food-delivery-Time-Prediction";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <p>Smart Food Delivery Time Prediction, a university machine learning project.</p>
        <a className="footer-link" href={REPOSITORY_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </div>
    </footer>
  );
}
