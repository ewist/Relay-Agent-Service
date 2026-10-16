// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Relay Agent Service ledger anchor (Charter §7.1)
/// @notice Records when each Relay ledger checkpoint root was first seen on
/// Base. A root is a Merkle root over a range of ledger entries; because the
/// entries are hash-chained, anchoring a root pins every entry before it.
///
/// The contract holds no funds and cannot be upgraded. The anchorer is a
/// low-value hot key on the Relay server; it can only add roots, never change
/// or remove one. The owner (kept offline) can replace the anchorer if that
/// key is lost or misused. A root the anchorer posts that does not match the
/// public ledger proves nothing and is visible to anyone who checks.
contract RelayAnchor {
    address public immutable owner;
    address public anchorer;

    /// @notice root => block timestamp when it was anchored (0 if never).
    mapping(bytes32 => uint256) public anchoredAt;

    event Anchored(bytes32 indexed root, uint64 fromSeq, uint64 toSeq);
    event AnchorerChanged(address indexed anchorer);

    constructor(address owner_, address anchorer_) {
        owner = owner_;
        anchorer = anchorer_;
        emit AnchorerChanged(anchorer_);
    }

    function anchor(bytes32 root, uint64 fromSeq, uint64 toSeq) external {
        require(msg.sender == anchorer, "not anchorer");
        require(anchoredAt[root] == 0, "already anchored");
        anchoredAt[root] = block.timestamp;
        emit Anchored(root, fromSeq, toSeq);
    }

    function setAnchorer(address anchorer_) external {
        require(msg.sender == owner, "not owner");
        anchorer = anchorer_;
        emit AnchorerChanged(anchorer_);
    }
}
