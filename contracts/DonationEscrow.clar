;; DonationEscrow.clar
;; Core smart contract for managing escrow of donations in the Transparent Educational Aid Distribution System.
;; This contract handles locking funds for campaigns, releasing them to verified recipients,
;; refunding donors if conditions fail, and provides transparency through immutable records.
;; It integrates with other contracts like CampaignManager, RecipientRegistry, and VerificationOracle.

;; Constants
(define-constant ERR-UNAUTHORIZED u100)
(define-constant ERR-INVALID-AMOUNT u101)
(define-constant ERR-ESCROW-NOT-FOUND u102)
(define-constant ERR-ESCROW-ALREADY-RELEASED u103)
(define-constant ERR-ESCROW-NOT-RELEASABLE u104)
(define-constant ERR-INSUFFICIENT-FUNDS u105)
(define-constant ERR-PAUSED u106)
(define-constant ERR-INVALID-RECIPIENT u107)
(define-constant ERR-CAMPAIGN-EXPIRED u108)
(define-constant ERR-ALREADY-REFUNDED u109)
(define-constant ERR-INVALID-VERIFICATION u110)
(define-constant ERR-MAX-DONORS-EXCEEDED u111)
(define-constant ERR-METADATA-TOO-LONG u112)

(define-constant MAX-DONORS-PER-ESCROW u100)
(define-constant MAX-METADATA-LEN u500)
(define-constant CONTRACT-OWNER tx-sender)

;; Data Maps
(define-map escrows
  { campaign-id: (string-ascii 32) }
  {
    recipient: principal,
    total-locked: uint,
    released: bool,
    release-conditions-met: bool,
    expiry-block: uint,
    metadata: (string-utf8 500),
    admin: principal,
    paused: bool
  }
)

(define-map donations
  { campaign-id: (string-ascii 32), donor: principal }
  {
    amount: uint,
    timestamp: uint,
    refunded: bool
  }
)

(define-map donor-lists
  { campaign-id: (string-ascii 32) }
  { donors: (list 100 principal) }
)

(define-map total-donated-by-donor
  { donor: principal }
  { total: uint }
)

;; Private Functions
(define-private (is-admin (campaign-id (string-ascii 32)) (caller principal))
  (match (map-get? escrows { campaign-id: campaign-id })
    escrow (is-eq (get admin escrow) caller)
    false
  )
)

(define-private (is-owner)
  (is-eq tx-sender CONTRACT-OWNER)
)

(define-private (check-amount (amount uint))
  (if (> amount u0)
    true
    false
  )
)

(define-private (append-donor (campaign-id (string-ascii 32)) (donor principal))
  (match (map-get? donor-lists { campaign-id: campaign-id })
    entry
      (let ((current-donors (get donors entry)))
        (if (< (len current-donors) MAX-DONORS-PER-ESCROW)
          (map-set donor-lists { campaign-id: campaign-id } { donors: (unwrap-panic (as-max-len? (append current-donors donor) u100)) })
          (err ERR-MAX-DONORS-EXCEEDED)
        )
      )
    (map-set donor-lists { campaign-id: campaign-id } { donors: (list donor) })
  )
)

(define-private (update-total-donated (donor principal) (amount uint))
  (match (map-get? total-donated-by-donor { donor: donor })
    entry (map-set total-donated-by-donor { donor: donor } { total: (+ (get total entry) amount) })
    (map-set total-donated-by-donor { donor: donor } { total: amount })
  )
)

;; Public Functions
(define-public (create-escrow 
  (campaign-id (string-ascii 32))
  (recipient principal)
  (expiry-block uint)
  (metadata (string-utf8 500)))
  (begin
    (asserts! (is-owner) (err ERR-UNAUTHORIZED))
    (asserts! (is-none (map-get? escrows { campaign-id: campaign-id })) (err ERR-ESCROW-NOT-FOUND)) ;; Actually, err if exists
    (asserts! (> expiry-block block-height) (err ERR-CAMPAIGN-EXPIRED))
    (asserts! (<= (len metadata) MAX-METADATA-LEN) (err ERR-METADATA-TOO-LONG))
    (map-set escrows
      { campaign-id: campaign-id }
      {
        recipient: recipient,
        total-locked: u0,
        released: false,
        release-conditions-met: false,
        expiry-block: expiry-block,
        metadata: metadata,
        admin: tx-sender,
        paused: false
      }
    )
    (ok true)
  )
)

(define-public (lock-funds 
  (campaign-id (string-ascii 32))
  (amount uint))
  (begin
    (asserts! (check-amount amount) (err ERR-INVALID-AMOUNT))
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (not (get paused escrow)) (err ERR-PAUSED))
          (asserts! (not (get released escrow)) (err ERR-ESCROW-ALREADY-RELEASED))
          (asserts! (< block-height (get expiry-block escrow)) (err ERR-CAMPAIGN-EXPIRED))
          (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { total-locked: (+ (get total-locked escrow) amount) })
          )
          (map-set donations
            { campaign-id: campaign-id, donor: tx-sender }
            {
              amount: amount,
              timestamp: block-height,
              refunded: false
            }
          )
          (try! (append-donor campaign-id tx-sender))
          (update-total-donated tx-sender amount)
          (print { event: "funds-locked", campaign: campaign-id, donor: tx-sender, amount: amount })
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (release-funds (campaign-id (string-ascii 32)))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (asserts! (not (get released escrow)) (err ERR-ESCROW-ALREADY-RELEASED))
          (asserts! (get release-conditions-met escrow) (err ERR-ESCROW-NOT-RELEASABLE))
          (asserts! (>= (as-contract stx-get-balance tx-sender) (get total-locked escrow)) (err ERR-INSUFFICIENT-FUNDS))
          (try! (as-contract (stx-transfer? (get total-locked escrow) tx-sender (get recipient escrow))))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { released: true })
          )
          (print { event: "funds-released", campaign: campaign-id, recipient: (get recipient escrow), amount: (get total-locked escrow) })
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (refund-donor (campaign-id (string-ascii 32)) (donor principal))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (or (is-eq tx-sender donor) (is-admin campaign-id tx-sender)) (err ERR-UNAUTHORIZED))
          (asserts! (not (get released escrow)) (err ERR-ESCROW-ALREADY-RELEASED))
          (match (map-get? donations { campaign-id: campaign-id, donor: donor })
            donation
              (begin
                (asserts! (not (get refunded donation)) (err ERR-ALREADY-REFUNDED))
                (try! (as-contract (stx-transfer? (get amount donation) tx-sender donor)))
                (map-set donations
                  { campaign-id: campaign-id, donor: donor }
                  (merge donation { refunded: true })
                )
                (map-set escrows
                  { campaign-id: campaign-id }
                  (merge escrow { total-locked: (- (get total-locked escrow) (get amount donation)) })
                )
                (print { event: "donor-refunded", campaign: campaign-id, donor: donor, amount: (get amount donation) })
                (ok true)
              )
            (err ERR-ESCROW-NOT-FOUND) ;; Reuse error, or new one
          )
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (set-release-conditions-met (campaign-id (string-ascii 32)) (met bool))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { release-conditions-met: met })
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (pause-escrow (campaign-id (string-ascii 32)))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { paused: true })
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (unpause-escrow (campaign-id (string-ascii 32)))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { paused: false })
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (update-metadata (campaign-id (string-ascii 32)) (new-metadata (string-utf8 500)))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (asserts! (<= (len new-metadata) MAX-METADATA-LEN) (err ERR-METADATA-TOO-LONG))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { metadata: new-metadata })
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (transfer-admin (campaign-id (string-ascii 32)) (new-admin principal))
  (begin
    (match (map-get? escrows { campaign-id: campaign-id })
      escrow
        (begin
          (asserts! (is-admin campaign-id tx-sender) (err ERR-UNAUTHORIZED))
          (map-set escrows
            { campaign-id: campaign-id }
            (merge escrow { admin: new-admin })
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

;; Read-Only Functions
(define-read-only (get-escrow-details (campaign-id (string-ascii 32)))
  (map-get? escrows { campaign-id: campaign-id })
)

(define-read-only (get-donation-details (campaign-id (string-ascii 32)) (donor principal))
  (map-get? donations { campaign-id: campaign-id, donor: donor })
)

(define-read-only (get-donor-list (campaign-id (string-ascii 32)))
  (match (map-get? donor-lists { campaign-id: campaign-id })
    entry (ok (get donors entry))
    (err ERR-ESCROW-NOT-FOUND)
  )
)

(define-read-only (get-total-donated-by (donor principal))
  (default-to u0 (get total (map-get? total-donated-by-donor { donor: donor })))
)

(define-read-only (is-escrow-paused (campaign-id (string-ascii 32)))
  (match (map-get? escrows { campaign-id: campaign-id })
    escrow (get paused escrow)
    false
  )
)

(define-read-only (get-escrow-balance (campaign-id (string-ascii 32)))
  (match (map-get? escrows { campaign-id: campaign-id })
    escrow (ok (get total-locked escrow))
    (err ERR-ESCROW-NOT-FOUND)
  )
)