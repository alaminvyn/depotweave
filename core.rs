//! WebAssembly interface for two distinct browser roles.
//! The client owns the secret; the evaluator build has no client exports.
use std::cell::RefCell;

use primus_ntt::U64NttTable;
use primus_tfhe_glwe_ntt::{Lwe, LweCiphertext, TfheContext, experimental};

#[cfg(feature = "client")]
use primus_tfhe_glwe_ntt::ClientKey;
#[cfg(feature = "evaluator")]
use primus_glwe::NttGlweKeySwitchingKey;
#[cfg(feature = "evaluator")]
use primus_tfhe_glwe_ntt::{ServerKey, bootstrapping_key::NttGlweBootstrappingKey};
use primus_tfhe_glwe_ntt::key::BlindRotationKey;

type Context = TfheContext<u64, U64NttTable>;

const MAX_POOLS: usize = 3;
const FLAGS_PER_POOL: usize = 7;
const MAX_VALUE: u32 = 15;
const MAX_PACKET: u32 = 64 * 1024 * 1024;

thread_local! {
    static PACKET: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    #[cfg(feature = "client")]
    static CLIENT: RefCell<Option<(Context, ClientKey<u64>)>> = const { RefCell::new(None) };
    #[cfg(feature = "evaluator")]
    static EVALUATOR: RefCell<Option<(Context, ServerKey<u64>)>> = const { RefCell::new(None) };
}

fn context() -> Context {
    Context::try_from_pbs_config(experimental::CLASSIC_PBS_U64)
        .expect("fixed Primus fixture")
}

#[unsafe(no_mangle)]
pub extern "C" fn packet(size: u32) -> u32 {
    if size > MAX_PACKET {
        return 0;
    }
    PACKET.with_borrow_mut(|packet| {
        packet.resize(size as usize, 0);
        packet.as_mut_ptr() as u32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn packet_len() -> u32 {
    PACKET.with_borrow(|packet| packet.len() as u32)
}

fn pack_words(packet: &mut Vec<u8>, words: &[u64]) {
    for &word in words {
        packet.extend_from_slice(&word.to_le_bytes());
    }
}

fn words(bytes: &[u8]) -> impl Iterator<Item = u64> + '_ {
    bytes.chunks_exact(8).map(|word| u64::from_le_bytes(word.try_into().unwrap()))
}

fn unpack_ciphertexts(
    context: &Context,
    packet: &[u8],
    count: usize,
) -> Option<Vec<LweCiphertext<u64>>> {
    let word_count = context.parameters().external_lwe_dimension().get() + 1;
    let stride = word_count * 8;
    if packet.len() != count * stride {
        return None;
    }
    let modulus = context.parameters().ring_modulus().value();
    packet.chunks_exact(stride).map(|chunk| {
        let coefficients: Vec<_> = words(chunk).collect();
        coefficients.iter().all(|&coefficient| coefficient < modulus).then_some(Lwe(coefficients))
    }).collect()
}

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "depotweave")]
unsafe extern "C" {
    fn fill_random(pointer: *mut u8, length: usize);
}

#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
unsafe extern "Rust" fn __getrandom_v03_custom(
    pointer: *mut u8,
    length: usize,
) -> Result<(), getrandom::Error> {
    // getrandom supplies an accessible writable buffer and the browser fills it.
    unsafe { fill_random(pointer, length) };
    Ok(())
}

#[cfg(feature = "client")]
#[unsafe(no_mangle)]
pub extern "C" fn client_start() -> u32 {
    let context = context();
    let mut rng: rand::rngs::StdRng = rand::make_rng();
    let Ok((client_key, evaluation_key)) = context.try_generate_keys(&mut rng) else {
        return 0;
    };
    let BlindRotationKey::Classic(rotation) = evaluation_key.blind_rotation_key() else {
        return 0;
    };
    PACKET.with_borrow_mut(|packet| {
        packet.clear();
        let coefficients = rotation.as_slice();
        packet.extend_from_slice(&(coefficients.len() as u32).to_le_bytes());
        pack_words(packet, coefficients);
        pack_words(packet, evaluation_key.glwe_key_switching_key().as_slice());
    });
    CLIENT.replace(Some((context, client_key)));
    packet_len()
}

#[cfg(feature = "client")]
#[unsafe(no_mangle)]
pub extern "C" fn client_encrypt() -> u32 {
    CLIENT.with_borrow(|client| {
        let Some((context, key)) = client else { return 0; };
        let mut rng: rand::rngs::StdRng = rand::make_rng();
        let Ok(encryptor) = context.encryptor(key.external_lwe_secret_key()) else { return 0; };
        PACKET.with_borrow_mut(|packet| {
            if !(1..=MAX_POOLS * 2).contains(&packet.len())
                || packet.iter().any(|&value| u32::from(value) > MAX_VALUE)
            {
                return 0;
            }
            let inputs = std::mem::take(packet);
            for &input in &inputs {
                let mut ciphertext = context.allocate_lwe_ciphertext();
                if encryptor.encrypt_padded_to(u64::from(input), ciphertext.as_mut_view(), &mut rng).is_err() {
                    return 0;
                }
                pack_words(packet, &ciphertext.0);
            }
            packet.len() as u32
        })
    })
}

#[cfg(feature = "client")]
#[unsafe(no_mangle)]
pub extern "C" fn client_decrypt(pools: u32) -> u32 {
    if !(1..=MAX_POOLS as u32).contains(&pools) {
        return 0;
    }
    CLIENT.with_borrow(|client| {
        let Some((context, key)) = client else { return 0; };
        let Ok(decryptor) = context.pbs_decryptor_with_message_modulus(key.external_lwe_secret_key(), 4) else {
            return 0;
        };
        PACKET.with_borrow_mut(|packet| {
            let Some(ciphertexts) = unpack_ciphertexts(context, packet, pools as usize * (FLAGS_PER_POOL + pools as usize)) else {
                return 0;
            };
            packet.clear();
            for ciphertext in &ciphertexts {
                match decryptor.decrypt(ciphertext.as_view()) {
                    Ok(bit @ 0..=1) => packet.push(bit as u8),
                    _ => return 0,
                }
            }
            packet.len() as u32
        })
    })
}

#[cfg(feature = "evaluator")]
#[unsafe(no_mangle)]
pub extern "C" fn evaluator_start() -> u32 {
    let context = context();
    let parameters = context.parameters();
    let small = parameters.small_lwe();
    let key = PACKET.with_borrow_mut(|packet| {
        let bytes = std::mem::take(packet);
        let (length, payload) = bytes.split_at_checked(4)?;
        if payload.len() % 8 != 0 {
            return None;
        }
        let rotation_bytes = (u32::from_le_bytes(length.try_into().ok()?) as usize).checked_mul(8)?;
        let (rotation, switching) = payload.split_at_checked(rotation_bytes)?;
        let rotation = NttGlweBootstrappingKey::from_ntt_data(
            words(rotation).collect(), small.dimension(), small.secret_key_distr(),
            small.cipher_modulus_value(), parameters.blind_rotation_params(),
        )?;
        let switching = NttGlweKeySwitchingKey::from_ntt_data(
            words(switching).collect(), parameters.glwe_key_switching(),
        )?;
        Some(ServerKey::new(BlindRotationKey::Classic(rotation), switching))
    });
    let Some(key) = key else { return 0; };
    if context.evaluator(&key).is_err() {
        return 0;
    }
    EVALUATOR.replace(Some((context, key)));
    1
}

#[cfg(feature = "evaluator")]
struct PoolPredicates {
    stock: [LweCiphertext<u64>; 2],
    joint_stock: LweCiphertext<u64>,
    eligible: [LweCiphertext<u64>; 2],
    ready: [LweCiphertext<u64>; 2],
}

#[cfg(feature = "evaluator")]
#[unsafe(no_mangle)]
pub extern "C" fn evaluator_allocate(pools: u32, order_a: u32, order_b: u32) -> u32 {
    use primus_tfhe_glwe_ntt::{BooleanGate, PbsMessageConfig};

    if !(1..=MAX_POOLS as u32).contains(&pools) ||
        !(1..=2).contains(&order_a) || !(1..=2).contains(&order_b) {
        return 0;
    }
    EVALUATOR.with_borrow(|state| {
        let Some((context, key)) = state else { return 0; };
        let messages = PbsMessageConfig::new(32).with_output_modulus(4);
        let Ok(compiler) = context.pbs_lookup_table_compiler_with_messages(messages) else { return 0; };
        let Ok(mut evaluator) = context.evaluator(key) else { return 0; };

        let mut config = experimental::CLASSIC_PBS_U64;
        config.messages = PbsMessageConfig::new(4);
        let Ok(boolean_context) = Context::try_from_pbs_config(config) else { return 0; };
        let Ok(mut gates) = boolean_context.boolean_evaluator(key) else { return 0; };

        // The compiler enumerates the public domain. The evaluator never decodes a private tuple.
        let stock_at_least = |packed: usize, demand: u32| {
            let stock = (packed / 4) as u32;
            let reserve = (packed % 4) as u32;
            u64::from(packed < 16 && stock >= reserve + demand)
        };
        let Ok(stock_table) = compiler.compile_interleaved_fn(2, |packed, lane|
            stock_at_least(packed, [order_a, order_b][lane])) else { return 0; };
        let Ok(joint_table) = compiler.compile_fn(|packed|
            stock_at_least(packed, order_a + order_b)) else { return 0; };
        let Ok(eligibility_table) = compiler.compile_interleaved_fn(2, |mask, lane| {
            let required = 0b0011 | (1 << (lane + 2));
            u64::from(mask < 16 && (mask & required) == required)
        }) else { return 0; };

        PACKET.with_borrow_mut(|packet| {
            let Some(inputs) = unpack_ciphertexts(context, packet, pools as usize * 2) else { return 0; };
            packet.clear();
            let allocate_pair = || std::array::from_fn(|_| context.allocate_lwe_ciphertext());
            let mut results = Vec::new();
            for slot in inputs.chunks_exact(2) {
                let mut pool = PoolPredicates {
                    stock: allocate_pair(), joint_stock: context.allocate_lwe_ciphertext(),
                    eligible: allocate_pair(), ready: allocate_pair(),
                };
                evaluator.apply_interleaved_lookup_table_to(slot[0].as_view(), &stock_table, &mut pool.stock);
                evaluator.apply_lookup_table_to(slot[0].as_view(), &joint_table, pool.joint_stock.as_mut_view());
                evaluator.apply_interleaved_lookup_table_to(slot[1].as_view(), &eligibility_table, &mut pool.eligible);
                for lane in 0..2 {
                    gates.evaluate_binary_to(BooleanGate::And, pool.stock[lane].as_view(),
                        pool.eligible[lane].as_view(), pool.ready[lane].as_mut_view());
                }
                for flag in [&pool.stock[0], &pool.stock[1], &pool.joint_stock, &pool.eligible[0],
                    &pool.eligible[1], &pool.ready[0], &pool.ready[1]] {
                    pack_words(packet, &flag.0);
                }
                results.push(pool);
            }

            let mut shared_eligibility = context.allocate_lwe_ciphertext();
            let mut plan = context.allocate_lwe_ciphertext();
            for (a, primary) in results.iter().enumerate() {
                for (b, secondary) in results.iter().enumerate() {
                    if a == b {
                        gates.evaluate_binary_to(BooleanGate::And, primary.eligible[0].as_view(),
                            primary.eligible[1].as_view(), shared_eligibility.as_mut_view());
                        gates.evaluate_binary_to(BooleanGate::And, shared_eligibility.as_view(),
                            primary.joint_stock.as_view(), plan.as_mut_view());
                    } else {
                        gates.evaluate_binary_to(BooleanGate::And, primary.ready[0].as_view(),
                            secondary.ready[1].as_view(), plan.as_mut_view());
                    }
                    pack_words(packet, &plan.0);
                }
            }
            packet.len() as u32
        })
    })
}
