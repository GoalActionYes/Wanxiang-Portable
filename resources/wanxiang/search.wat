(module
 (memory (export "memory") 1)
 (func $sum (param $x v128) (result i32)
  (i32.add (i32.add (i32x4.extract_lane 0 (local.get $x)) (i32x4.extract_lane 1 (local.get $x)))
           (i32.add (i32x4.extract_lane 2 (local.get $x)) (i32x4.extract_lane 3 (local.get $x)))))
 ;; [0,704) query, packed rows at 1024, output dot/L1 pairs at 50000
 (func (export "score") (param $n i32) (param $color i32)
  (local $base i32)(local $off i32)(local $dest i32)
  (local $a v128)(local $b v128)(local $dot v128)(local $sad v128)(local $diff v128)
  (local.set $base (i32.const 1024))
  (local.set $dest (i32.const 50000))
  (loop $rows
   (local.set $dot (v128.const i32x4 0 0 0 0))
   (local.set $sad (local.get $dot))
   (local.set $off (i32.const 0))
   (loop $dotloop
    (local.set $a (v128.load (local.get $off)))
    (local.set $b (v128.load (i32.add (local.get $base) (local.get $off))))
    (local.set $dot (i32x4.add (local.get $dot)
      (i32x4.add
       (i32x4.dot_i16x8_s (i16x8.extend_low_i8x16_s (local.get $a)) (i16x8.extend_low_i8x16_s (local.get $b)))
       (i32x4.dot_i16x8_s (i16x8.extend_high_i8x16_s (local.get $a)) (i16x8.extend_high_i8x16_s (local.get $b))))))
    (local.set $off (i32.add (local.get $off) (i32.const 16)))
    (br_if $dotloop (i32.lt_u (local.get $off) (i32.const 512))))
   (if (local.get $color) (then
    (loop $grid
     (local.set $a (v128.load (local.get $off)))
     (local.set $b (v128.load (i32.add (local.get $base) (local.get $off))))
     (local.set $diff (v128.or (i8x16.sub_sat_u (local.get $a) (local.get $b)) (i8x16.sub_sat_u (local.get $b) (local.get $a))))
     (local.set $sad (i32x4.add (local.get $sad) (i32x4.extadd_pairwise_i16x8_u (i16x8.extadd_pairwise_i8x16_u (local.get $diff)))))
     (local.set $off (i32.add (local.get $off) (i32.const 16)))
     (br_if $grid (i32.lt_u (local.get $off) (i32.const 704))))))
   (i32.store (local.get $dest) (call $sum (local.get $dot)))
   (i32.store offset=4 (local.get $dest) (call $sum (local.get $sad)))
   (local.set $dest (i32.add (local.get $dest) (i32.const 8)))
   (local.set $base (i32.add (local.get $base) (i32.const 708)))
   (local.set $n (i32.sub (local.get $n) (i32.const 1)))
   (br_if $rows (local.get $n))))
)