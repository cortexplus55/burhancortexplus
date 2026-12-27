/** Örnek kadraj, kamera izni veya kullanıcının özel bir görseli gerekmeden gösterilir. */
export function PhotoGuide({ blurry = false }: { blurry?: boolean }) {
  return (
    <figure className={blurry ? "st-photo-guide is-blurry" : "st-photo-guide"}>
      <div className="st-photo-frame" aria-hidden>
        <div className="st-photo-paper">
          <div>
            <small>Matematik · Denklem</small>
            <p><span>1</span>2x + 3 = 11</p>
            {blurry ? <p><span>2</span>3y − 6 = 9</p> : (
              <>
                <strong>x kaçtır?</strong>
                <div className="st-photo-options">
                  <span>A) 3</span><span>B) 4</span><span>C) 5</span><span>D) 6</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <figcaption>
        <strong>Örnek kadraj</strong>
        <span>{blurry ? "Bulanık çekim" : "Tek soru"}</span>
      </figcaption>
    </figure>
  );
}
