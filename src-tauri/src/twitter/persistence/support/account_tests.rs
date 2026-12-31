use super::*;

#[test]
fn supported_accounts_are_case_insensitive_and_fail_closed() {
    assert_eq!(supported_account(None), Some("USAC_Bull"));
    assert_eq!(supported_account(Some("@nyse_uamy")), Some("NYSE_UAMY"));
    assert_eq!(supported_account(Some("someone_else")), None);
}

#[test]
fn account_keys_are_safe_directory_names() {
    assert_eq!(account_key("@USAC_Bull"), "usac_bull");
    assert_eq!(account_key("NYSE_UAMY"), "nyse_uamy");
}
