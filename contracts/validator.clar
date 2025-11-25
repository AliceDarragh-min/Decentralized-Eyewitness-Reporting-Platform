(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-REPORT-NOT-FOUND u101)
(define-constant ERR-ALREADY-VOTED u102)
(define-constant ERR-INVALID-AMOUNT u103)
(define-constant ERR-VOTING-CLOSED u104)
(define-constant ERR-VOTING-ACTIVE u105)
(define-constant ERR-INSUFFICIENT-STAKE u106)
(define-constant ERR-THRESHOLD-NOT-REACHED u107)
(define-constant ERR-REWARD-CLAIMED u108)
(define-constant ERR-ZERO-STAKE u109)

(define-constant VOTING-DURATION u1440)
(define-constant MIN-STAKE u1000000)
(define-constant VALIDATION-THRESHOLD u51)

(define-data-var next-report-id uint u0)

(define-map reports
  uint
  {
    submitter: principal,
    ipfs-hash: (string-ascii 64),
    created-at: uint,
    voting-ends-at: uint,
    total-stake-yes: uint,
    total-stake-no: uint,
    validated: (optional bool),
    closed: bool
  }
)

(define-map votes
  { report-id: uint, voter: principal }
  { stake: uint, vote: bool }
)

(define-map rewards-claimed
  { report-id: uint, voter: principal }
  bool
)

(define-read-only (get-report (report-id uint))
  (map-get? reports report-id)
)

(define-read-only (get-vote (report-id uint) (voter principal))
  (map-get? votes { report-id: report-id, voter: voter })
)

(define-read-only (get-voting-status (report-id uint))
  (match (map-get? reports report-id)
    report
    (let ((ended (> block-height (get voting-ends-at report))))
      (ok {
        ended: ended,
        validated: (get validated report),
        total-yes: (get total-stake-yes report),
        total-no: (get total-stake-no report)
      }))
    (err ERR-REPORT-NOT-FOUND))
)

(define-private (is-voting-active (report-id uint))
  (match (map-get? reports report-id)
    report (and (not (get closed report)) (<= block-height (get voting-ends-at report)))
    false)
)

(define-public (initiate-report-validation (ipfs-hash (string-ascii 64)))
  (let ((report-id (var-get next-report-id))
        (ends-at (+ block-height VOTING-DURATION)))
    (map-set reports report-id
      {
        submitter: tx-sender,
        ipfs-hash: ipfs-hash,
        created-at: block-height,
        voting-ends-at: ends-at,
        total-stake-yes: u0,
        total-stake-no: u0,
        validated: none,
        closed: false
      })
    (var-set next-report-id (+ report-id u1))
    (print { event: "validation-initiated", report-id: report-id })
    (ok report-id))
)

(define-public (stake-vote (report-id uint) (vote bool) (amount uint))
  (let ((report (unwrap! (map-get? reports report-id) (err ERR-REPORT-NOT-FOUND)))
        (existing (map-get? votes { report-id: report-id, voter: tx-sender })))
    (asserts! (>= amount MIN-STAKE) (err ERR-INSUFFICIENT-STAKE))
    (asserts! (is-voting-active report-id) (err ERR-VOTING-CLOSED))
    (asserts! (is-none existing) (err ERR-ALREADY-VOTED))
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    (map-set votes
      { report-id: report-id, voter: tx-sender }
      { stake: amount, vote: vote })
    (if vote
      (map-set reports report-id
        (merge report { total-stake-yes: (+ (get total-stake-yes report) amount) }))
      (map-set reports report-id
        (merge report { total-stake-no: (+ (get total-stake-no report) amount) })))
    (print { event: "vote-staked", report-id: report-id, voter: tx-sender, vote: vote, amount: amount })
    (ok true))
)

(define-public (close-voting (report-id uint))
  (let ((report (unwrap! (map-get? reports report-id) (err ERR-REPORT-NOT-FOUND))))
    (asserts! (not (get closed report)) (err ERR-VOTING-CLOSED))
    (asserts! (>= block-height (get voting-ends-at report)) (err ERR-VOTING-ACTIVE))
    (let ((yes (get total-stake-yes report))
          (no (get total-stake-no report))
          (total (+ yes no))
          (threshold-percent (/ (* yes u100) (if (is-eq total u0) u1 total))))
      (map-set reports report-id
        (merge report {
          validated: (if (>= threshold-percent VALIDATION-THRESHOLD) (some true) (some false)),
          closed: true
        }))
      (print { event: "voting-closed", report-id: report-id, validated: (>= threshold-percent VALIDATION-THRESHOLD) })
      (ok true)))
)

(define-public (claim-reward (report-id uint))
  (let ((report (unwrap! (map-get? reports report-id) (err ERR-REPORT-NOT-FOUND)))
        (vote-entry (unwrap! (map-get? votes { report-id: report-id, voter: tx-sender }) (err ERR-NOT-AUTHORIZED)))
        (claimed (default-to false (map-get? rewards-claimed { report-id: report-id, voter: tx-sender }))))
    (asserts! (get closed report) (err ERR-VOTING-ACTIVE))
    (asserts! (is-some (get validated report)) (err ERR-VOTING-ACTIVE))
    (asserts! (not claimed) (err ERR-REWARD-CLAIMED))
    (let ((validated (unwrap! (get validated report) (err ERR-THRESHOLD-NOT-REACHED)))
          (won (is-eq validated (get vote vote-entry)))
          (stake (get stake vote-entry))
          (reward (if won (* stake u2) u0)))
      (map-set rewards-claimed
        { report-id: report-id, voter: tx-sender }
        true)
      (if (> reward u0)
        (try! (as-contract (stx-transfer? reward tx-sender tx-sender)))
        (ok u0))
      (print { event: "reward-claimed", report-id: report-id, voter: tx-sender, amount: reward })
      (ok reward)))
)

(define-public (emergency-withdraw (report-id uint))
  (let ((vote-entry (map-get? votes { report-id: report-id, voter: tx-sender }))
        (report (unwrap! (map-get? reports report-id) (err ERR-REPORT-NOT-FOUND))))
    (asserts! (is-some vote-entry) (err ERR-NOT-AUTHORIZED))
    (asserts! (get closed report) (err ERR-VOTING-ACTIVE))
    (let ((stake (get stake (unwrap! vote-entry (err ERR-NOT-AUTHORIZED)))))
      (map-delete votes { report-id: report-id, voter: tx-sender })
      (try! (as-contract (stx-transfer? stake tx-sender tx-sender)))
      (ok stake)))
)