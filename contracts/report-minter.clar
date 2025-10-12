report-minter.clar
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-IPFS-HASH u101)
(define-constant ERR-INVALID-GEO-DATA u102)
(define-constant ERR-INVALID-TIMESTAMP u103)
(define-constant ERR-INVALID-USER-ID u104)
(define-constant ERR-REPORT-ALREADY-EXISTS u105)
(define-constant ERR-REPORT-NOT-FOUND u106)
(define-constant ERR-INVALID-VIEWS u107)
(define-constant ERR-INVALID-VALIDATED u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-METADATA u110)
(define-constant ERR-INVALID-CATEGORY u111)
(define-constant ERR-INVALID-URGENCY u112)
(define-constant ERR-INVALID-LOCATION-PRECISION u113)
(define-constant ERR-INVALID-REPORT-TYPE u114)
(define-constant ERR-INVALID-EXPIRY u115)
(define-constant ERR-INVALID-FEE u116)
(define-constant ERR-MAX-REPORTS-EXCEEDED u117)
(define-constant ERR-INVALID-UPDATE-PARAM u118)
(define-constant ERR-REPORT-UPDATE-NOT-ALLOWED u119)
(define-constant ERR-INVALID-PRINCIPAL u120)

(define-data-var next-report-id uint u0)
(define-data-var max-reports uint u100000)
(define-data-var submission-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map reports
  uint
  {
    submitter: principal,
    ipfs-hash: (string-ascii 64),
    geo-data: (string-ascii 32),
    timestamp: uint,
    views: uint,
    validated: bool,
    metadata: (string-utf8 256),
    category: (string-ascii 32),
    urgency: uint,
    location-precision: uint,
    report-type: (string-ascii 32),
    expiry: uint
  }
)

(define-map reports-by-hash
  (string-ascii 64)
  uint)

(define-map report-updates
  uint
  {
    update-ipfs-hash: (string-ascii 64),
    update-geo-data: (string-ascii 32),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-report (id uint))
  (map-get? reports id)
)

(define-read-only (get-report-updates (id uint))
  (map-get? report-updates id)
)

(define-read-only (is-report-registered (hash (string-ascii 64)))
  (is-some (map-get? reports-by-hash hash))
)

(define-private (validate-ipfs-hash (hash (string-ascii 64)))
  (if (and (> (len hash) u0) (<= (len hash) u64))
    (ok true)
    (err ERR-INVALID-IPFS-HASH))
)

(define-private (validate-geo-data (geo (string-ascii 32)))
  (if (and (> (len geo) u0) (<= (len geo) u32))
    (ok true)
    (err ERR-INVALID-GEO-DATA))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-user-id (uid uint))
  (if (> uid u0)
    (ok true)
    (err ERR-INVALID-USER-ID))
)

(define-private (validate-views (v uint))
  (if (>= v u0)
    (ok true)
    (err ERR-INVALID-VIEWS))
)

(define-private (validate-validated (val bool))
  (ok true)
)

(define-private (validate-metadata (meta (string-utf8 256)))
  (if (<= (len meta) u256)
    (ok true)
    (err ERR-INVALID-METADATA))
)

(define-private (validate-category (cat (string-ascii 32)))
  (if (and (> (len cat) u0) (<= (len cat) u32))
    (ok true)
    (err ERR-INVALID-CATEGORY))
)

(define-private (validate-urgency (urg uint))
  (if (and (>= urg u1) (<= urg u10))
    (ok true)
    (err ERR-INVALID-URGENCY))
)

(define-private (validate-location-precision (prec uint))
  (if (and (>= prec u1) (<= prec u100))
    (ok true)
    (err ERR-INVALID-LOCATION-PRECISION))
)

(define-private (validate-report-type (rtype (string-ascii 32)))
  (if (or (is-eq rtype "eyewitness") (is-eq rtype "news") (is-eq rtype "disaster"))
    (ok true)
    (err ERR-INVALID-REPORT-TYPE))
)

(define-private (validate-expiry (exp uint))
  (if (> exp block-height)
    (ok true)
    (err ERR-INVALID-EXPIRY))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR-INVALID-PRINCIPAL))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-reports (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID_UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-reports new-max)
    (ok true)
  )
)

(define-public (set-submission-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-FEE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set submission-fee new-fee)
    (ok true)
  )
)

(define-public (submit-report
  (user-id uint)
  (ipfs-hash (string-ascii 64))
  (geo-data (string-ascii 32))
  (metadata (string-utf8 256))
  (category (string-ascii 32))
  (urgency uint)
  (location-precision uint)
  (report-type (string-ascii 32))
  (expiry uint)
)
  (let (
    (next-id (var-get next-report-id))
    (current-max (var-get max-reports))
    (authority (var-get authority-contract))
  )
    (asserts! (< next-id current-max) (err ERR-MAX-REPORTS-EXCEEDED))
    (try! (validate-user-id user-id))
    (try! (validate-ipfs-hash ipfs-hash))
    (try! (validate-geo-data geo-data))
    (try! (validate-timestamp block-height))
    (try! (validate-metadata metadata))
    (try! (validate-category category))
    (try! (validate-urgency urgency))
    (try! (validate-location-precision location-precision))
    (try! (validate-report-type report-type))
    (try! (validate-expiry expiry))
    (asserts! (is-none (map-get? reports-by-hash ipfs-hash)) (err ERR-REPORT-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get submission-fee) tx-sender authority-recipient))
    )
    (map-set reports next-id
      {
        submitter: tx-sender,
        ipfs-hash: ipfs-hash,
        geo-data: geo-data,
        timestamp: block-height,
        views: u0,
        validated: false,
        metadata: metadata,
        category: category,
        urgency: urgency,
        location-precision: location-precision,
        report-type: report-type,
        expiry: expiry
      }
    )
    (map-set reports-by-hash ipfs-hash next-id)
    (var-set next-report-id (+ next-id u1))
    (print { event: "report-submitted", id: next-id })
    (ok next-id)
  )
)

(define-public (update-report
  (report-id uint)
  (update-ipfs-hash (string-ascii 64))
  (update-geo-data (string-ascii 32))
)
  (let ((report (map-get? reports report-id)))
    (match report
      r
        (begin
          (asserts! (is-eq (get submitter r) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-ipfs-hash update-ipfs-hash))
          (try! (validate-geo-data update-geo-data))
          (let ((existing (map-get? reports-by-hash update-ipfs-hash)))
            (match existing
              existing-id
                (asserts! (is-eq existing-id report-id) (err ERR-REPORT-ALREADY-EXISTS))
              (begin true)
            )
          )
          (let ((old-hash (get ipfs-hash r)))
            (if (is-eq old-hash update-ipfs-hash)
              (ok true)
              (begin
                (map-delete reports-by-hash old-hash)
                (map-set reports-by-hash update-ipfs-hash report-id)
                (ok true)
              )
            )
          )
          (map-set reports report-id
            {
              submitter: (get submitter r),
              ipfs-hash: update-ipfs-hash,
              geo-data: update-geo-data,
              timestamp: block-height,
              views: (get views r),
              validated: (get validated r),
              metadata: (get metadata r),
              category: (get category r),
              urgency: (get urgency r),
              location-precision: (get location-precision r),
              report-type: (get report-type r),
              expiry: (get expiry r)
            }
          )
          (map-set report-updates report-id
            {
              update-ipfs-hash: update-ipfs-hash,
              update-geo-data: update-geo-data,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "report-updated", id: report-id })
          (ok true)
        )
      (err ERR-REPORT-NOT-FOUND)
    )
  )
)

(define-public (increment-views (report-id uint))
  (let ((report (map-get? reports report-id)))
    (match report
      r
        (begin
          (map-set reports report-id
            (merge r { views: (+ (get views r) u1) })
          )
          (ok true)
        )
      (err ERR-REPORT-NOT-FOUND)
    )
  )
)

(define-public (set-validated (report-id uint) (new-validated bool))
  (let ((report (map-get? reports report-id)))
    (match report
      r
        (begin
          (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
          (map-set reports report-id
            (merge r { validated: new-validated })
          )
          (ok true)
        )
      (err ERR-REPORT-NOT-FOUND)
    )
  )
)

(define-public (get-report-count)
  (ok (var-get next-report-id))
)

(define-public (check-report-existence (hash (string-ascii 64)))
  (ok (is-report-registered hash))
)